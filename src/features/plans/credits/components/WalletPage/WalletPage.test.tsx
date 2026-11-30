// @vitest-environment jsdom
/**
 * The wallet: the closed state, the balance and what expires, the packs (for
 * billing.manage, and for a member without it), monthly credits in every state,
 * Pro's monthly line, the lots, the history with its signs and pages, and the
 * failed-payment sheet.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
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
  usePathname: () => "/settings/billing/credits",
}))
vi.mock("@iconify/react", () => ({ Icon: () => null }))
const toast = vi.hoisted(() => ({ show: vi.fn() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => toast }))
vi.mock("@/shared/components/ui", () => ({
  BackHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))
vi.mock("../../services/credits.api", () => ({
  getWalletApi: vi.fn(),
  getCreditHistoryApi: vi.fn(),
}))
vi.mock("../../../services/billing.api", () => ({ cancelSubscriptionApi: vi.fn() }))
const packs = vi.hoisted(() => ({
  buy: vi.fn(),
  busyKey: null as string | null,
  busy: false,
  options: {} as { onPending?: () => void; onFailed?: (reason: string) => void },
}))
vi.mock("../../usePackCheckout", () => ({
  usePackCheckout: (_account: unknown, options: typeof packs.options) => {
    packs.options = options
    return packs
  },
}))
const checkout = vi.hoisted(() => ({
  start: vi.fn(),
  startSwitch: vi.fn(),
  startResume: vi.fn(),
  busy: false,
}))
vi.mock("../../../checkout/useCheckout", () => ({
  OPENING_PAYMENT_LABEL: "Opening payment…",
  useCheckout: () => checkout,
}))

import { PERSON_ACCOUNT, orgAccount } from "../../../billing"
import { cancelSubscriptionApi } from "../../../services/billing.api"
import { CREDITS_GRACE_LINE } from "../../credits"
import { getCreditHistoryApi, getWalletApi } from "../../services/credits.api"
import { PACKS, creditsSubscription, lot, transaction, wallet } from "../../testing"
import WalletPage from "./WalletPage"

const getWallet = vi.mocked(getWalletApi)
const getHistory = vi.mocked(getCreditHistoryApi)

function mount(account = PERSON_ACCOUNT) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <WalletPage account={account} />
    </QueryClientProvider>
  )
}

const ready = () => screen.findByText("Your balance")

beforeEach(() => {
  vi.clearAllMocks()
  packs.busyKey = null
  packs.busy = false
  checkout.busy = false
  getHistory.mockResolvedValue({ results: [], next_cursor: null })
})

afterEach(cleanup)

describe("closed", () => {
  it("is a calm coming-soon state with nothing to buy", async () => {
    getWallet.mockResolvedValue(wallet({ credits_open: false, packs: [], plans: [] }))
    mount()
    expect(await screen.findByRole("heading", { name: "Credits are coming soon" })).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.queryByText("Buy credits")).toBeNull()
  })
})

describe("the balance", () => {
  it("shows the balance, what expires soon, and what credits are for", async () => {
    getWallet.mockResolvedValue(
      wallet({
        balance: 1240,
        expiring_soon: { credits: 40, expires_at: "2026-12-12T06:00:00Z" },
      })
    )
    mount()
    await ready()
    const hero = screen.getByText("Your balance").closest("section") as HTMLElement
    expect(within(hero).getByText("1,240")).toBeTruthy()
    expect(within(hero).getByText("credits")).toBeTruthy()
    expect(screen.getByText("40 expire on 12 Dec 2026")).toBeTruthy()
    expect(
      screen.getByText(
        "Credits pay for boosts: promote your trials, posts, page or profile. Boosts are coming soon."
      )
    ).toBeTruthy()
  })

  it("drops the boosts-soon line once boosts are open", async () => {
    getWallet.mockResolvedValue(wallet({ boosts_open: true }))
    mount()
    await ready()
    expect(screen.queryByText(/Boosts are coming soon/)).toBeNull()
  })

  it("says what Pro brings every month", async () => {
    getWallet.mockResolvedValue(
      wallet({ monthly: { credits: 50, next_grant_at: "2027-01-12T06:00:00Z" } })
    )
    mount()
    await ready()
    expect(
      screen.getByText("Pro adds 50 credits every month. Next: 12 Jan 2027. They last one month.")
    ).toBeTruthy()
  })

  it("is a calm retry when the wallet can't load", async () => {
    getWallet.mockRejectedValueOnce(new Error("down")).mockResolvedValue(wallet())
    mount()
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }))
    await ready()
  })
})

describe("packs", () => {
  it("offers each pack with its bonus, price and chip, and buys it", async () => {
    getWallet.mockResolvedValue(wallet())
    mount()
    await ready()

    const list = screen.getByRole("heading", { name: "Buy credits" }).parentElement as HTMLElement
    const popular = within(list).getByText("Popular").closest("li") as HTMLElement
    expect(within(popular).getByText("500 + 50 bonus")).toBeTruthy()
    expect(within(popular).getByText("₹499")).toBeTruthy()
    expect(within(list).getByText("Credits you buy last 12 months.")).toBeTruthy()

    fireEvent.click(within(popular).getByRole("button", { name: "Buy 550 credits" }))
    expect(packs.buy).toHaveBeenCalledWith(PACKS[1])
  })

  it("reads Opening payment… on the pack being bought, and holds the rest", async () => {
    packs.busyKey = "credits_550"
    packs.busy = true
    getWallet.mockResolvedValue(wallet())
    mount()
    await ready()
    expect(screen.getByRole("button", { name: "Opening payment…" })).toBeTruthy()
    for (const button of screen.getAllByRole("button", { name: /^Buy / })) {
      expect((button as HTMLButtonElement).disabled).toBe(true)
    }
  })

  it("tells a club member without billing.manage who can buy", async () => {
    getWallet.mockResolvedValue(wallet({ can_manage: false, balance: 200 }))
    mount(orgAccount("org-1"))
    await ready()
    expect(screen.queryByRole("button", { name: /^Buy / })).toBeNull()
    expect(screen.queryByRole("button", { name: "Subscribe" })).toBeNull()
    expect(screen.getAllByText("Only an owner can buy credits.").length).toBeGreaterThan(0)
    expect(screen.getByText("200")).toBeTruthy()
  })

  it("shows the failed-payment sheet with Razorpay's reason", async () => {
    getWallet.mockResolvedValue(wallet())
    mount()
    await ready()
    act(() => packs.options.onFailed?.("Payment declined by bank"))
    const sheet = await screen.findByRole("dialog")
    expect(within(sheet).getByRole("heading", { name: "Payment didn’t go through" })).toBeTruthy()
    expect(within(sheet).getByText("Payment declined by bank")).toBeTruthy()
    fireEvent.click(within(sheet).getByRole("button", { name: "Try again" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })
})

describe("monthly credits", () => {
  it("offers the plans when there is no subscription", async () => {
    getWallet.mockResolvedValue(wallet())
    mount()
    await ready()
    expect(screen.getByText("300 credits every month · ₹249/month")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Subscribe" }))
    expect(checkout.start).toHaveBeenCalledWith("credits_person_300", "month")
  })

  it("shows an active one, and stops it behind a confirm", async () => {
    getWallet.mockResolvedValue(wallet({ subscription: creditsSubscription() }))
    vi.mocked(cancelSubscriptionApi).mockResolvedValue({} as never)
    mount()
    await ready()
    expect(screen.getByText("Credits 300 / month")).toBeTruthy()
    expect(screen.getByText("Next charge ₹249 on 28 Dec 2026")).toBeTruthy()
    expect(screen.getByText("UPI · ra•••@okhdfcbank")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Subscribe" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("Stop monthly credits?")).toBeTruthy()
    expect(
      within(dialog).getByText(
        "You keep the credits you have; no more will arrive after 28 Dec 2026."
      )
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop monthly credits" }))
    await waitFor(() =>
      expect(cancelSubscriptionApi).toHaveBeenCalledWith(PERSON_ACCOUNT, "credits")
    )
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Monthly credits stopped" })
      )
    )
  })

  it("offers Resume while a cancelled one still runs", async () => {
    getWallet.mockResolvedValue(
      wallet({ subscription: creditsSubscription({ cancel_at_period_end: true }) })
    )
    mount()
    await ready()
    expect(screen.getByText("Stops on 28 Dec 2026. You won't be charged again.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Resume" }))
    expect(checkout.startResume).toHaveBeenCalledWith("credits")
  })

  it("says a failed renewal is being retried", async () => {
    getWallet.mockResolvedValue(
      wallet({ subscription: creditsSubscription({ status: "pending", in_grace: true }) })
    )
    mount()
    await ready()
    expect(screen.getByText(CREDITS_GRACE_LINE)).toBeTruthy()
    expect(screen.getByText("Payment due · retrying")).toBeTruthy()
  })
})

describe("your credits and history", () => {
  it("labels each lot by where it came from, soonest first", async () => {
    getWallet.mockResolvedValue(
      wallet({
        balance: 350,
        lots: [
          lot({ id: "a", source: "pro_monthly", credits_total: 50, credits_remaining: 30, expires_at: "2026-12-28T06:00:00Z" }),
          lot({ id: "b", source: "grant", credits_total: 100, credits_remaining: 100, expires_at: "2027-03-01T06:00:00Z" }),
          lot({ id: "c", source: "autopay", credits_total: 300, credits_remaining: 220 }),
        ],
      })
    )
    mount()
    await ready()
    const section = screen.getByRole("heading", { name: "Your credits" }).parentElement as HTMLElement
    const rows = within(section).getAllByRole("listitem")
    expect(rows.map((row) => row.textContent)).toEqual([
      "Pro monthly30 left of 50Expires 28 Dec 2026",
      "From Goatza100 left of 100Expires 1 Mar 2027",
      "Monthly credits220 left of 300Expires 28 Nov 2027",
    ])
  })

  it("lists the ledger with signs, kinds and balances, page by page", async () => {
    getWallet.mockResolvedValue(wallet())
    getHistory
      .mockResolvedValueOnce({
        results: [
          transaction(2, { kind: "debit", amount: -30, balance_after: 70, reason: "Boost · trial" }),
          transaction(1),
        ],
        next_cursor: "c1",
      })
      .mockResolvedValueOnce({
        results: [transaction(0, { kind: "expire", amount: -5, balance_after: 0, reason: "Expired" })],
        next_cursor: null,
      })
    mount()
    await ready()

    const section = (await screen.findByRole("heading", { name: "History" }))
      .parentElement as HTMLElement
    await within(section).findByText("Boost · trial")
    expect(within(section).getByText("−30")).toBeTruthy()
    expect(within(section).getByText("+100")).toBeTruthy()
    expect(within(section).getByText("Balance 70")).toBeTruthy()
    expect(within(section).getByText("Spent · 28 Nov 2026")).toBeTruthy()

    fireEvent.click(within(section).getByRole("button", { name: "Load more" }))
    await within(section).findByText("Expired · 28 Nov 2026")
    expect(getHistory).toHaveBeenLastCalledWith(PERSON_ACCOUNT, "c1")
    expect(within(section).queryByRole("button", { name: "Load more" })).toBeNull()
  })
})
