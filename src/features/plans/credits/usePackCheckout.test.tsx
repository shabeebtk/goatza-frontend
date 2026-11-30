// @vitest-environment jsdom
/**
 * usePackCheckout: our order → Razorpay (order mode) → confirm with OUR
 * purchase id → a toast, one flow at a time, each refusal its sentence.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import { AxiosError, AxiosHeaders } from "axios"
import { beforeEach, describe, expect, it, vi } from "vitest"

const toast = vi.hoisted(() => ({ show: vi.fn() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => toast }))
vi.mock("./services/credits.api", () => ({
  startPackCheckoutApi: vi.fn(),
  confirmPackCheckoutApi: vi.fn(),
}))
vi.mock("../checkout/razorpay", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../checkout/razorpay")>()),
  openRazorpay: vi.fn(),
}))

import { CREDITS_CLOSED_MESSAGE, PAYMENTS_PAUSED_MESSAGE, PERSON_ACCOUNT, orgAccount } from "../billing"
import { openRazorpay } from "../checkout/razorpay"
import { PAYMENT_RECEIVED_PENDING } from "./credits"
import { creditsKeys } from "./hooks/useCredits"
import { confirmPackCheckoutApi, startPackCheckoutApi } from "./services/credits.api"
import { PACKS, lot, wallet } from "./testing"
import type { PackCheckoutStart } from "./types"
import { usePackCheckout } from "./usePackCheckout"

const start = vi.mocked(startPackCheckoutApi)
const confirm = vi.mocked(confirmPackCheckoutApi)
// The order-mode signature: vi.mocked reads the subscription one.
const open = openRazorpay as unknown as ReturnType<typeof vi.fn>

const PACK = PACKS[1]
const STARTED: PackCheckoutStart = {
  purchase_id: "ours-p1",
  checkout: {
    key: "rzp_test_publickey",
    order_id: "order_razorpay_1",
    amount: 49900,
    currency: "INR",
    name: "Goatza",
    description: "Credits · 550 (500 + 50 bonus)",
    prefill: {},
    notes: { goatza_purchase_id: "ours-p1" },
    theme: { color: "#00b562" },
  },
}

function refusal(status: number, code: string, message: string) {
  return new AxiosError(message, "ERR_BAD_RESPONSE", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message, data: { code } },
  })
}

function mount(account = PERSON_ACCOUNT) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, "invalidateQueries")
  const onPending = vi.fn()
  const onFailed = vi.fn()
  const view = renderHook(() => usePackCheckout(account, { onPending, onFailed }), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  return { ...view, client, invalidate, onPending, onFailed }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("usePackCheckout", () => {
  it("confirms with OUR purchase id, never the order id checkout returns", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({
      payment_id: "pay_1",
      order_id: "order_somebody_else",
      signature: "sig_1",
    })
    confirm.mockResolvedValue({ ...wallet({ balance: 550 }), lot: lot() })
    const { result, client, invalidate, onPending } = mount()

    await act(() => result.current.buy(PACK))

    expect(start).toHaveBeenCalledWith(PERSON_ACCOUNT, "credits_550")
    expect(open).toHaveBeenCalledWith(STARTED.checkout)
    expect(confirm).toHaveBeenCalledWith(PERSON_ACCOUNT, {
      purchase_id: "ours-p1",
      payment_id: "pay_1",
      signature: "sig_1",
    })
    expect(JSON.stringify(confirm.mock.calls[0][1])).not.toContain("order_")
    expect(toast.show).toHaveBeenCalledWith({ title: "550 credits added", variant: "success" })
    expect(client.getQueryData(creditsKeys.wallet(PERSON_ACCOUNT))).toEqual(wallet({ balance: 550 }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["billing", "person"] })
    expect(onPending).not.toHaveBeenCalled()
    expect(result.current.busyKey).toBeNull()
  })

  it("asks as the club for a club", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", order_id: "o", signature: "s" })
    confirm.mockResolvedValue({ ...wallet(), lot: lot() })
    const { result, invalidate } = mount(orgAccount("org-1"))
    await act(() => result.current.buy(PACK))
    expect(start).toHaveBeenCalledWith(orgAccount("org-1"), "credits_550")
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["billing", "org:org-1"] })
  })

  it("does nothing when the window is closed", async () => {
    start.mockResolvedValue(STARTED)
    open.mockRejectedValue({ kind: "dismissed" })
    const { result, onFailed } = mount()
    await act(() => result.current.buy(PACK))
    expect(confirm).not.toHaveBeenCalled()
    expect(toast.show).not.toHaveBeenCalled()
    expect(onFailed).not.toHaveBeenCalled()
  })

  it("hands a failed payment to the result sheet with Razorpay's reason", async () => {
    start.mockResolvedValue(STARTED)
    open.mockRejectedValue({ kind: "failed", reason: "Payment declined by bank" })
    const { result, onFailed } = mount()
    await act(() => result.current.buy(PACK))
    expect(onFailed).toHaveBeenCalledWith("Payment declined by bank")
    expect(confirm).not.toHaveBeenCalled()
  })

  it("says the payment arrived and polls when the confirm gets no answer", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", order_id: "o", signature: "s" })
    confirm.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"))
    const { result, onPending } = mount()
    await act(() => result.current.buy(PACK))
    expect(toast.show).toHaveBeenCalledWith({ title: PAYMENT_RECEIVED_PENDING, variant: "info" })
    expect(onPending).toHaveBeenCalledTimes(1)
  })

  it("polls too when the server is still confirming it", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", order_id: "o", signature: "s" })
    confirm.mockResolvedValue({ ...wallet(), purchase: { id: "ours-p1", status: "created" }, lot: null })
    const { result, onPending } = mount()
    await act(() => result.current.buy(PACK))
    expect(toast.show).toHaveBeenCalledWith({ title: PAYMENT_RECEIVED_PENDING, variant: "info" })
    expect(onPending).toHaveBeenCalledTimes(1)
  })

  it("turns refusals into sentences", async () => {
    start.mockRejectedValueOnce(refusal(403, "credits_closed", "Credits aren't available yet."))
    const { result } = mount()
    await act(() => result.current.buy(PACK))
    expect(toast.show).toHaveBeenLastCalledWith({ title: CREDITS_CLOSED_MESSAGE, variant: "error" })

    start.mockRejectedValueOnce(refusal(503, "payments_unavailable", "Provider down"))
    await act(() => result.current.buy(PACK))
    expect(toast.show).toHaveBeenLastCalledWith({ title: PAYMENTS_PAUSED_MESSAGE, variant: "error" })

    start.mockResolvedValueOnce(STARTED)
    open.mockResolvedValueOnce({ payment_id: "p", order_id: "o", signature: "s" })
    confirm.mockRejectedValueOnce(
      refusal(400, "invalid_signature", "We couldn't confirm this payment.")
    )
    await act(() => result.current.buy(PACK))
    expect(toast.show).toHaveBeenLastCalledWith({
      title: "We couldn't confirm this payment.",
      variant: "error",
    })
  })

  it("starts one flow at a time", async () => {
    let finish: (value: PackCheckoutStart) => void = () => undefined
    start.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    open.mockResolvedValue({ payment_id: "p", order_id: "o", signature: "s" })
    confirm.mockResolvedValue({ ...wallet(), lot: lot() })
    const { result } = mount()

    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.buy(PACK)
    })
    expect(result.current.busyKey).toBe("credits_550")
    await act(() => result.current.buy(PACKS[0]))
    expect(start).toHaveBeenCalledTimes(1)

    await act(async () => {
      finish(STARTED)
      await first
    })
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(result.current.busy).toBe(false)
  })
})
