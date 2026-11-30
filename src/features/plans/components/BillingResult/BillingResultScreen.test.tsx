// @vitest-environment jsdom
/**
 * The result screen: success once the server says Pro, the pending state at
 * 60 s (still asking, slower), and the failed state with Razorpay's reason.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => null }))
vi.mock("../../services/billing.api", () => ({ getBillingSummaryApi: vi.fn() }))
vi.mock("../../services/plans.api", () => ({ getEntitlementsApi: vi.fn() }))

import { useAuthStore } from "@/store/auth.store"
import { PERSON_ACCOUNT, orgAccount } from "../../billing"
import { getBillingSummaryApi } from "../../services/billing.api"
import { getEntitlementsApi } from "../../services/plans.api"
import { entitlements } from "../../testing"
import type { BillingSummary } from "../../types"
import BillingResultScreen, { PATIENCE_MS, POLL_FAST_MS, POLL_SLOW_MS } from "./BillingResultScreen"

const getSummary = vi.mocked(getBillingSummaryApi)

const FREE: BillingSummary = {
  plan: { key: "club_free", name: "Free", tier: "free" },
  subscription: null,
  scheduled: null,
  can_manage: true,
  subscriptions_open: true,
  prices: { month: null, year: null },
}

const PRO: BillingSummary = {
  ...FREE,
  plan: { key: "club_pro", name: "Club Pro", tier: "pro" },
  subscription: {
    id: "sub-1",
    plan_key: "club_pro",
    plan_name: "Club Pro",
    interval: "year",
    amount: 799900,
    currency: "INR",
    status: "active",
    in_grace: false,
    current_period_end: "2027-11-25T06:00:00Z",
    next_charge_at: "2027-11-25T06:00:00Z",
    cancel_at_period_end: false,
    method_detail: "UPI · ra•••@okhdfcbank",
  },
}

function mount(props: Partial<React.ComponentProps<typeof BillingResultScreen>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BillingResultScreen account={orgAccount("org-1")} {...props} />
    </QueryClientProvider>
  )
}

/** A paragraph by its whole text, the date span included. */
const lead = (text: string) =>
  screen.getByText((_, el) => el?.tagName === "P" && el.textContent === text)

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** React Query tells its observers on a 0 ms timer: one more tick to see an answer. */
const flush = () => advance(20)

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: false })
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: "user-1", username: "olive", name: "Olive Owner" },
    actorType: "organization",
    actorId: "org-1",
    organizations: [{ id: "org-1", name: "Kannur FA" }],
  } as never)
  vi.mocked(getEntitlementsApi).mockResolvedValue(
    entitlements({ plan: { key: "club_pro", name: "Club Pro", tier: "pro", is_default: false } })
  )
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("after a payment", () => {
  it("asks every 2 s and turns to success once the plan is Pro", async () => {
    getSummary.mockResolvedValueOnce(FREE).mockResolvedValueOnce(FREE).mockResolvedValue(PRO)
    mount()
    await advance(0)
    expect(screen.getByRole("heading", { name: "Confirming your payment…" })).toBeTruthy()

    await advance(POLL_FAST_MS)
    await flush()
    expect(screen.queryByRole("heading", { name: "You’re Pro" })).toBeNull()
    await advance(POLL_FAST_MS)
    await flush()

    expect(screen.getByRole("heading", { name: "You’re Pro" })).toBeTruthy()
    expect(lead("Kannur FA is on Club Pro until 25 Nov 2027.")).toBeTruthy()
    expect(screen.getByRole("heading", { name: "Unlocked now" })).toBeTruthy()
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
    expect(screen.getByRole("link", { name: "Go to dashboard" }).getAttribute("href")).toBe(
      "/organization/admin/org-1/dashboard"
    )
    expect(screen.getByRole("link", { name: "Open Billing" }).getAttribute("href")).toBe(
      "/organization/admin/org-1/billing"
    )
    expect(screen.getByText("Your receipt is in Billing and in your email.")).toBeTruthy()
    expect(getSummary).toHaveBeenCalledWith({ kind: "organization", orgId: "org-1" })

    // Pro: no more asking.
    const calls = getSummary.mock.calls.length
    await advance(POLL_SLOW_MS * 2)
    expect(getSummary.mock.calls.length).toBe(calls)
  })

  it("a person's success leads to their profile", async () => {
    useAuthStore.setState({ actorType: "user", actorId: null } as never)
    vi.mocked(getEntitlementsApi).mockResolvedValue(
      entitlements({
        account: { type: "person", id: "user-1" },
        plan: { key: "player_pro", name: "Player Pro", tier: "pro", is_default: false },
      })
    )
    getSummary.mockResolvedValue({
      ...PRO,
      plan: { key: "player_pro", name: "Player Pro", tier: "pro" },
    })
    mount({ account: PERSON_ACCOUNT })
    await advance(0)
    expect(lead("Olive Owner is on Player Pro until 25 Nov 2027.")).toBeTruthy()
    expect(screen.getByRole("link", { name: "View your profile" }).getAttribute("href")).toBe(
      "/profile/olive"
    )
  })

  it("is pending at 60 s, and keeps asking every 10 s while open", async () => {
    getSummary.mockResolvedValue(FREE)
    mount()
    await advance(0)

    await advance(PATIENCE_MS - 1)
    expect(screen.queryByText(/UPI payments can take a minute/)).toBeNull()
    await advance(1)
    expect(screen.getByRole("heading", { name: "Confirming your payment" })).toBeTruthy()
    expect(screen.getByText(/UPI payments can take a minute\. This page updates by itself/)).toBeTruthy()

    const calls = getSummary.mock.calls.length
    expect(calls).toBeGreaterThanOrEqual(PATIENCE_MS / POLL_FAST_MS - 1)
    await advance(POLL_FAST_MS)
    // Now slower: 2 s is no longer enough for another ask.
    await advance(POLL_SLOW_MS)
    expect(getSummary.mock.calls.length).toBeGreaterThan(calls)
    expect(getSummary.mock.calls.length).toBeLessThanOrEqual(calls + 2)

    getSummary.mockResolvedValue(PRO)
    await advance(POLL_SLOW_MS)
    await flush()
    expect(screen.getByRole("heading", { name: "You’re Pro" })).toBeTruthy()
  })
})

describe("a failed payment", () => {
  it("says nothing was charged, gives the reason, and the two ways on", async () => {
    getSummary.mockResolvedValue(FREE)
    mount({ account: PERSON_ACCOUNT, failed: true, reason: "Payment declined by bank" })
    await advance(0)

    expect(screen.getByRole("heading", { name: "Payment didn’t go through" })).toBeTruthy()
    expect(
      screen.getByText(
        /You're still on Free and nothing was charged\. If money left your account, it comes back automatically in 5–7 days\./
      )
    ).toBeTruthy()
    expect(screen.getByText("Payment declined by bank")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe(
      "/pricing?for=player"
    )
    expect(screen.getByRole("link", { name: "Contact support" }).getAttribute("href")).toBe(
      "/contact"
    )
  })

  it("a failed switch leaves Pro on Pro, and tries again from Billing", async () => {
    getSummary.mockResolvedValue(PRO)
    mount({ failed: true })
    await advance(0)
    expect(screen.getByText(/Your plan hasn't changed and nothing was charged\./)).toBeTruthy()
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe(
      "/organization/admin/org-1/billing"
    )
  })
})
