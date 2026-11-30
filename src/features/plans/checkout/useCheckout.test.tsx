// @vitest-environment jsdom
/**
 * useCheckout: our endpoint → Razorpay → confirm (with OUR id) → the result
 * screen, one flow at a time, each refusal its sentence.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import { AxiosError, AxiosHeaders } from "axios"
import { beforeEach, describe, expect, it, vi } from "vitest"

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => nav }))
const toast = vi.hoisted(() => ({ show: vi.fn() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => toast }))
vi.mock("../services/billing.api", () => ({
  startCheckoutApi: vi.fn(),
  confirmCheckoutApi: vi.fn(),
  switchSubscriptionApi: vi.fn(),
  resumeSubscriptionApi: vi.fn(),
}))
vi.mock("./razorpay", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./razorpay")>()),
  openRazorpay: vi.fn(),
}))

import { PAYMENTS_PAUSED_MESSAGE, PERSON_ACCOUNT, orgAccount } from "../billing"
import {
  confirmCheckoutApi,
  resumeSubscriptionApi,
  startCheckoutApi,
  switchSubscriptionApi,
} from "../services/billing.api"
import type { CheckoutStart } from "../types"
import { RAZORPAY_LOAD_ERROR, openRazorpay } from "./razorpay"
import { useCheckout } from "./useCheckout"

const start = vi.mocked(startCheckoutApi)
const confirm = vi.mocked(confirmCheckoutApi)
const open = vi.mocked(openRazorpay)

const STARTED: CheckoutStart = {
  subscription_id: "ours-1",
  checkout: {
    key: "rzp_test_publickey",
    subscription_id: "sub_razorpay_1",
    name: "Goatza",
    description: "Player Pro · Monthly",
    prefill: {},
    notes: { goatza_subscription_id: "ours-1" },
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

function mount(account = PERSON_ACCOUNT, endings?: Parameters<typeof useCheckout>[1]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, "invalidateQueries")
  const view = renderHook(() => useCheckout(account, endings), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  return { ...view, invalidate }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("useCheckout", () => {
  it("confirms with OUR subscription id, then opens the result screen", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({
      payment_id: "pay_1",
      // What checkout hands back — never sent as ours.
      subscription_id: "sub_somebody_else",
      signature: "sig_1",
    })
    confirm.mockResolvedValue({} as never)
    const { result, invalidate } = mount()

    await act(() => result.current.start("player_pro", "year"))

    expect(start).toHaveBeenCalledWith(PERSON_ACCOUNT, "player_pro", "year")
    expect(open).toHaveBeenCalledWith(STARTED.checkout)
    expect(confirm).toHaveBeenCalledWith(PERSON_ACCOUNT, {
      subscription_id: "ours-1",
      payment_id: "pay_1",
      signature: "sig_1",
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["plans"] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["billing", "person"] })
    expect(nav.push).toHaveBeenCalledWith("/settings/billing/welcome")
    expect(toast.show).not.toHaveBeenCalled()
    expect(result.current.busy).toBe(false)
  })

  it("goes to the club's result screen for a club", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockResolvedValue({} as never)
    const { result } = mount(orgAccount("org-1"))
    await act(() => result.current.start("club_pro", "month"))
    expect(nav.push).toHaveBeenCalledWith("/organization/admin/org-1/billing/welcome")
  })

  it("starts one flow at a time", async () => {
    let finish: (value: CheckoutStart) => void = () => undefined
    start.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockResolvedValue({} as never)
    const { result } = mount()

    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.start("player_pro", "month")
    })
    expect(result.current.busy).toBe(true)
    await act(() => result.current.start("player_pro", "month"))
    await act(() => result.current.startResume())
    expect(start).toHaveBeenCalledTimes(1)
    expect(resumeSubscriptionApi).not.toHaveBeenCalled()

    await act(async () => {
      finish(STARTED)
      await first
    })
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(result.current.busy).toBe(false)
  })

  it("shows nothing when the person closes Razorpay's window", async () => {
    start.mockResolvedValue(STARTED)
    open.mockRejectedValue({ kind: "dismissed" })
    const { result } = mount()
    await act(() => result.current.start("player_pro", "month"))
    expect(toast.show).not.toHaveBeenCalled()
    expect(nav.push).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it("takes a failed payment to the result screen with its reason", async () => {
    start.mockResolvedValue(STARTED)
    open.mockRejectedValue({ kind: "failed", reason: "Payment declined by bank" })
    const { result } = mount()
    await act(() => result.current.start("player_pro", "month"))
    expect(nav.push).toHaveBeenCalledWith(
      "/settings/billing/welcome?status=failed&reason=Payment+declined+by+bank"
    )
    expect(confirm).not.toHaveBeenCalled()
  })

  it("says the server's sentence for a refusal", async () => {
    start.mockRejectedValue(refusal(409, "use_switch", "You're already on Player Pro."))
    const { result } = mount()
    await act(() => result.current.start("player_pro", "year"))
    expect(toast.show).toHaveBeenCalledWith({
      title: "You're already on Player Pro.",
      variant: "error",
    })
    expect(open).not.toHaveBeenCalled()
  })

  it("has its own words for paused payments and for no connection", async () => {
    start.mockRejectedValueOnce(refusal(503, "payments_unavailable", "Down."))
    const { result } = mount()
    await act(() => result.current.start("player_pro", "year"))
    expect(toast.show).toHaveBeenLastCalledWith({ title: PAYMENTS_PAUSED_MESSAGE, variant: "error" })

    start.mockRejectedValueOnce(new AxiosError("Network Error", "ERR_NETWORK"))
    await act(() => result.current.start("player_pro", "year"))
    expect(toast.show).toHaveBeenLastCalledWith({
      title: "Couldn't reach Goatza. Check your connection and try again.",
      variant: "error",
    })
  })

  it("says why the payment window would not open", async () => {
    start.mockResolvedValue(STARTED)
    open.mockRejectedValue(new Error(RAZORPAY_LOAD_ERROR))
    const { result } = mount()
    await act(() => result.current.start("player_pro", "year"))
    expect(toast.show).toHaveBeenCalledWith({ title: RAZORPAY_LOAD_ERROR, variant: "error" })
  })

  it("an invalid signature is said, and nothing moves on", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockRejectedValue(refusal(400, "invalid_signature", "We couldn't confirm this payment."))
    const { result } = mount()
    await act(() => result.current.start("player_pro", "year"))
    expect(toast.show).toHaveBeenCalledWith({
      title: "We couldn't confirm this payment.",
      variant: "error",
    })
    expect(nav.push).not.toHaveBeenCalled()
  })

  it("a confirm with no answer still goes to the result screen, which asks", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"))
    const { result } = mount()
    await act(() => result.current.start("player_pro", "year"))
    expect(nav.push).toHaveBeenCalledWith("/settings/billing/welcome")
  })

  it("switch and resume go through their own endpoints", async () => {
    vi.mocked(switchSubscriptionApi).mockResolvedValue(STARTED)
    vi.mocked(resumeSubscriptionApi).mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockResolvedValue({} as never)
    const { result } = mount()
    await act(() => result.current.startSwitch("year"))
    await act(() => result.current.startResume())
    expect(switchSubscriptionApi).toHaveBeenCalledWith(PERSON_ACCOUNT, "year")
    expect(resumeSubscriptionApi).toHaveBeenCalledWith(PERSON_ACCOUNT)
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(confirm.mock.calls[0][1].subscription_id).toBe("ours-1")
  })
})

describe("useCheckout with its own endings (monthly credits)", () => {
  it("calls onDone instead of opening the result screen", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockResolvedValue({} as never)
    const onDone = vi.fn()
    const { result } = mount(PERSON_ACCOUNT, { onDone })
    await act(() => result.current.start("credits_person_300", "month"))
    expect(start).toHaveBeenCalledWith(PERSON_ACCOUNT, "credits_person_300", "month")
    expect(onDone).toHaveBeenCalledWith(true)
    expect(nav.push).not.toHaveBeenCalled()
  })

  it("tells onDone when the confirm got no answer", async () => {
    start.mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"))
    const onDone = vi.fn()
    const { result } = mount(PERSON_ACCOUNT, { onDone })
    await act(() => result.current.start("credits_person_300", "month"))
    expect(onDone).toHaveBeenCalledWith(false)
  })

  it("hands a failed payment to onFailed", async () => {
    start.mockResolvedValue(STARTED)
    open.mockRejectedValue({ kind: "failed", reason: "Declined" })
    const onFailed = vi.fn()
    const { result } = mount(PERSON_ACCOUNT, { onFailed })
    await act(() => result.current.start("credits_person_300", "month"))
    expect(onFailed).toHaveBeenCalledWith("Declined")
    expect(nav.push).not.toHaveBeenCalled()
  })

  it("resumes the monthly credits with kind credits", async () => {
    vi.mocked(resumeSubscriptionApi).mockResolvedValue(STARTED)
    open.mockResolvedValue({ payment_id: "p", subscription_id: "s", signature: "x" })
    confirm.mockResolvedValue({} as never)
    const { result } = mount(PERSON_ACCOUNT, { onDone: vi.fn() })
    await act(() => result.current.startResume("credits"))
    expect(resumeSubscriptionApi).toHaveBeenCalledWith(PERSON_ACCOUNT, "credits")
  })
})
