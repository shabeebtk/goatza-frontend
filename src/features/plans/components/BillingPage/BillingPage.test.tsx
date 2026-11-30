// @vitest-environment jsdom
/**
 * Billing: the banners, the plan card and its offers, a scheduled start, the
 * cancel flow, what a member without billing.manage sees, Free, and receipts.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/settings/billing",
}))
vi.mock("@iconify/react", () => ({ Icon: () => null }))
const toast = vi.hoisted(() => ({ show: vi.fn() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => toast }))
vi.mock("@/shared/components/ui", () => ({
  BackHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))
vi.mock("../../services/billing.api", () => ({
  getBillingSummaryApi: vi.fn(),
  getPaymentsApi: vi.fn(),
  cancelSubscriptionApi: vi.fn(),
}))
vi.mock("../../services/plans.api", () => ({ getEntitlementsApi: vi.fn() }))
vi.mock("../../credits/services/credits.api", () => ({ getWalletApi: vi.fn() }))
const checkout = vi.hoisted(() => ({
  start: vi.fn(),
  startSwitch: vi.fn(),
  startResume: vi.fn(),
  busy: false,
}))
vi.mock("../../checkout/useCheckout", () => ({
  OPENING_PAYMENT_LABEL: "Opening payment…",
  useCheckout: () => checkout,
}))

import { useAuthStore } from "@/store/auth.store"
import { PERSON_ACCOUNT, orgAccount } from "../../billing"
import {
  cancelSubscriptionApi,
  getBillingSummaryApi,
  getPaymentsApi,
} from "../../services/billing.api"
import { getWalletApi } from "../../credits/services/credits.api"
import { wallet } from "../../credits/testing"
import { getEntitlementsApi } from "../../services/plans.api"
import { entitlements } from "../../testing"
import type { BillingSummary, PaymentRow } from "../../types"
import BillingPage from "./BillingPage"

const getSummary = vi.mocked(getBillingSummaryApi)
const getPayments = vi.mocked(getPaymentsApi)

function summary(overrides: Partial<BillingSummary> = {}): BillingSummary {
  return {
    plan: { key: "player_pro", name: "Player Pro", tier: "pro" },
    subscription: {
      id: "sub-1",
      plan_key: "player_pro",
      plan_name: "Player Pro",
      interval: "month",
      amount: 9900,
      currency: "INR",
      status: "active",
      in_grace: false,
      current_period_end: "2026-12-25T06:00:00Z",
      next_charge_at: "2026-12-25T06:00:00Z",
      cancel_at_period_end: false,
      method_detail: "UPI · ra•••@okhdfcbank",
    },
    scheduled: null,
    can_manage: true,
    subscriptions_open: true,
    prices: {
      month: { amount: 9900, currency: "INR" },
      year: { amount: 79900, currency: "INR" },
    },
    ...overrides,
  }
}

function payment(n: number, overrides: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: `pay-${n}`,
    receipt_number: `GZ-2026-${String(n).padStart(6, "0")}`,
    status: "captured",
    paid_at: "2026-11-25T06:00:00Z",
    amount: 9900,
    currency: "INR",
    description: "Player Pro · Monthly",
    method_detail: "UPI · ra•••@okhdfcbank",
    ...overrides,
  }
}

function mount(account = PERSON_ACCOUNT) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BillingPage account={account} />
    </QueryClientProvider>
  )
}

const ready = () => screen.findByRole("heading", { name: /Player Pro|You’re on|Club Pro/ })

beforeEach(() => {
  vi.clearAllMocks()
  checkout.busy = false
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: "user-1", username: "asha" },
    actorType: "user",
    actorId: null,
  } as never)
  getPayments.mockResolvedValue({ results: [], next_cursor: null })
  vi.mocked(getEntitlementsApi).mockReturnValue(new Promise(() => undefined))
  vi.mocked(getWalletApi).mockResolvedValue(wallet({ credits_open: false }))
})

afterEach(cleanup)

describe("the plan", () => {
  it("shows the plan, its price and the next charge, with the yearly offer", async () => {
    getSummary.mockResolvedValue(summary())
    mount()
    await ready()

    const card = screen.getByRole("region", { name: /Player Pro/ })
    expect(within(card).getByText("₹99")).toBeTruthy()
    expect(within(card).getByText("Next charge ₹99 on 25 Dec 2026")).toBeTruthy()
    fireEvent.click(within(card).getByRole("button", { name: "Switch to yearly · save 32%" }))
    expect(checkout.startSwitch).toHaveBeenCalledWith("year")
  })

  it("offers monthly from yearly", async () => {
    getSummary.mockResolvedValue(
      summary({ subscription: { ...summary().subscription!, interval: "year", amount: 79900 } })
    )
    mount()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Switch to monthly" }))
    expect(checkout.startSwitch).toHaveBeenCalledWith("month")
  })

  it("no switch without both prices", async () => {
    getSummary.mockResolvedValue(summary({ prices: { month: { amount: 9900, currency: "INR" }, year: null } }))
    mount()
    await ready()
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull()
  })

  it("in grace: the banner, and the card says payment is due", async () => {
    getSummary.mockResolvedValue(
      summary({
        subscription: { ...summary().subscription!, status: "pending", in_grace: true },
      })
    )
    mount()
    await ready()
    expect(
      screen.getByText(/Your renewal didn’t go through\. We’ll try again over the next few days\. Pro stays on meanwhile/)
    ).toBeTruthy()
    expect(screen.getByText("Payment due · retrying")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull()
  })

  it("cancelled: the banner with Resume Pro, the end date, and no switch or cancel", async () => {
    getSummary.mockResolvedValue(
      summary({
        subscription: {
          ...summary().subscription!,
          cancel_at_period_end: true,
          next_charge_at: null,
        },
      })
    )
    mount()
    await ready()
    expect(screen.getByText("Pro ends on 25 Dec 2026. You won’t be charged again.")).toBeTruthy()
    expect(screen.getByText("Ends on 25 Dec 2026")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Resume Pro" }))
    expect(checkout.startResume).toHaveBeenCalled()
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull()
    expect(screen.queryByRole("button", { name: "Cancel Pro" })).toBeNull()
  })

  it("a switch waiting to start shows its line", async () => {
    getSummary.mockResolvedValue(
      summary({
        subscription: { ...summary().subscription!, cancel_at_period_end: true },
        scheduled: {
          id: "sub-2",
          interval: "year",
          amount: 799900,
          starts_at: "2027-11-25T06:00:00Z",
          status: "authenticated",
        },
      })
    )
    mount()
    await ready()
    expect(screen.getByText("Yearly starts on 25 Nov 2027 (₹7,999)")).toBeTruthy()
    // A waiting switch is not an ending: no "Pro ends" banner.
    expect(screen.queryByText(/Pro ends on/)).toBeNull()
  })

  it("the payment method and how to change it", async () => {
    getSummary.mockResolvedValue(summary())
    mount()
    await ready()
    expect(screen.getByText("UPI · ra•••@okhdfcbank")).toBeTruthy()
    expect(
      screen.getByText(
        "To change it, cancel and subscribe again, or update the AutoPay mandate in your UPI app."
      )
    ).toBeTruthy()
  })

  it("Free: says so, with See plans, and no receipts section when there are none", async () => {
    getSummary.mockResolvedValue(
      summary({
        plan: { key: "player_free", name: "Free", tier: "free" },
        subscription: null,
        prices: { month: null, year: null },
      })
    )
    mount()
    expect(await screen.findByRole("heading", { name: "You’re on Free" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "See plans" }).getAttribute("href")).toBe(
      "/pricing?for=player"
    )
    await waitFor(() => expect(getPayments).toHaveBeenCalled())
    expect(screen.queryByRole("heading", { name: "Receipts" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Cancel Pro" })).toBeNull()
  })
})

describe("cancelling", () => {
  it("asks first, then cancels at period end", async () => {
    getSummary.mockResolvedValue(summary())
    vi.mocked(cancelSubscriptionApi).mockResolvedValue(
      summary({ subscription: { ...summary().subscription!, cancel_at_period_end: true } })
    )
    mount()
    await ready()

    fireEvent.click(screen.getByRole("button", { name: "Cancel Pro" }))
    const dialog = await screen.findByRole("alertdialog").catch(() => screen.getByRole("dialog"))
    expect(within(dialog).getByText("Cancel Player Pro?")).toBeTruthy()
    expect(
      within(dialog).getByText(
        "It stays on until 25 Dec 2026 and you won't be charged again. Nothing is deleted."
      )
    ).toBeTruthy()
    expect(cancelSubscriptionApi).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel plan" }))
    await waitFor(() => expect(cancelSubscriptionApi).toHaveBeenCalledWith(PERSON_ACCOUNT))
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Player Pro is cancelled", variant: "success" })
      )
    )
  })

  it("keeping it changes nothing", async () => {
    getSummary.mockResolvedValue(summary())
    mount()
    await ready()
    fireEvent.click(screen.getByRole("button", { name: "Cancel Pro" }))
    fireEvent.click(await screen.findByRole("button", { name: "Keep it" }))
    expect(cancelSubscriptionApi).not.toHaveBeenCalled()
  })
})

describe("a club member without billing.manage", () => {
  it("sees the plan, no actions, and the owner line", async () => {
    getSummary.mockResolvedValue(
      summary({
        plan: { key: "club_pro", name: "Club Pro", tier: "pro" },
        subscription: {
          ...summary().subscription!,
          plan_key: "club_pro",
          plan_name: "Club Pro",
          cancel_at_period_end: true,
        },
        can_manage: false,
      })
    )
    mount(orgAccount("org-1"))
    await ready()
    expect(screen.getByText("Only an owner can change the plan.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Switch to|Resume Pro|Cancel Pro/ })).toBeNull()
    expect(getPayments).not.toHaveBeenCalled()
    expect(getSummary).toHaveBeenCalledWith({ kind: "organization", orgId: "org-1" })
  })
})

describe("what you're using", () => {
  it("meters the limits that have a count; no meter without a limit", async () => {
    vi.mocked(getEntitlementsApi).mockResolvedValue(
      entitlements({
        account: { type: "person", id: "user-1" },
        features: [
          { ...entitlements().features[0], key: "person.highlights", name: "Highlight videos", limit: 10, used: 4 },
          { ...entitlements().features[0], key: "person.x", name: "Clips", limit: null, used: 5 },
          { ...entitlements().features[0], key: "person.y", name: "Nothing counted", used: null },
        ],
      })
    )
    getSummary.mockResolvedValue(summary())
    mount()
    await ready()
    expect(await screen.findByText("4 of 10")).toBeTruthy()
    expect(screen.getByText("5 · no limit")).toBeTruthy()
    expect(screen.queryByText("Nothing counted")).toBeNull()
    expect(screen.getAllByRole("meter")).toHaveLength(1)
  })
})

describe("receipts", () => {
  it("lists them, each opening its receipt, and loads more by cursor", async () => {
    getSummary.mockResolvedValue(summary())
    getPayments
      .mockResolvedValueOnce({
        results: Array.from({ length: 20 }, (_, i) => payment(i + 1)),
        next_cursor: "cursor-2",
      })
      .mockResolvedValueOnce({
        results: [payment(21, { status: "failed", receipt_number: null })],
        next_cursor: null,
      })
    mount()
    await screen.findByRole("heading", { name: "Receipts" })

    const links = screen.getAllByRole("link", { name: /Player Pro · Monthly/ })
    expect(links).toHaveLength(20)
    expect(links[0].getAttribute("href")).toBe("/settings/billing/receipts/pay-1")
    expect(links[0].textContent).toContain("25 Nov 2026")
    expect(links[0].textContent).toContain("₹99")
    expect(links[0].textContent).toContain("Paid")

    fireEvent.click(screen.getByRole("button", { name: "Load more" }))
    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: /Player Pro · Monthly/ })).toHaveLength(21)
    )
    expect(getPayments).toHaveBeenLastCalledWith(PERSON_ACCOUNT, "cursor-2")
    expect(screen.getByText("Failed")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })
})

describe("loading and errors", () => {
  it("shows a skeleton, then a calm retry on an error", async () => {
    getSummary.mockRejectedValueOnce(new Error("down")).mockResolvedValue(summary())
    mount()
    expect(screen.getByLabelText("Loading your plan")).toBeTruthy()
    expect(await screen.findByText("Couldn’t load your plan right now.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await ready()).toBeTruthy()
  })
})

describe("the Credits card", () => {
  it("shows the balance, what expires and the way to the wallet while credits are open", async () => {
    vi.mocked(getWalletApi).mockResolvedValue(
      wallet({ balance: 1240, expiring_soon: { credits: 40, expires_at: "2026-12-12T06:00:00Z" } })
    )
    getSummary.mockResolvedValue(summary())
    mount()
    await ready()
    const card = await screen.findByRole("region", { name: "Credits" })
    expect(within(card).getByText("1,240")).toBeTruthy()
    expect(within(card).getByText("40 expire on 12 Dec 2026")).toBeTruthy()
    expect(within(card).getByRole("link", { name: "Open wallet" }).getAttribute("href")).toBe(
      "/settings/billing/credits"
    )
  })

  it("leads a club to its own wallet", async () => {
    vi.mocked(getWalletApi).mockResolvedValue(wallet({ balance: 5 }))
    getSummary.mockResolvedValue(summary())
    mount(orgAccount("org-1"))
    await ready()
    const card = await screen.findByRole("region", { name: "Credits" })
    expect(within(card).getByRole("link", { name: "Open wallet" }).getAttribute("href")).toBe(
      "/organization/admin/org-1/billing/credits"
    )
  })

  it("is not there while credits are closed, nor when the wallet can't load", async () => {
    getSummary.mockResolvedValue(summary())
    mount()
    await ready()
    await waitFor(() => expect(getWalletApi).toHaveBeenCalled())
    expect(screen.queryByRole("region", { name: "Credits" })).toBeNull()

    cleanup()
    vi.mocked(getWalletApi).mockRejectedValue(new Error("down"))
    mount()
    await ready()
    await waitFor(() => expect(getWalletApi).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole("region", { name: "Credits" })).toBeNull()
  })
})
