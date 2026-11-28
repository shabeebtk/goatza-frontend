// @vitest-environment jsdom
/**
 * /pricing: the toggles, the prices, every kind of table cell, and the states the
 * switchboard can put it in.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => nav }))
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => null }))

const toast = vi.hoisted(() => ({ show: vi.fn() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => toast }))
vi.mock("../../services/plans.api", () => ({ getEntitlementsApi: vi.fn() }))
const checkout = vi.hoisted(() => ({ start: vi.fn(), busy: false, account: undefined as unknown }))
vi.mock("../../checkout/useCheckout", () => ({
  OPENING_PAYMENT_LABEL: "Opening payment…",
  useCheckout: (account: unknown) => {
    checkout.account = account
    return { busy: checkout.busy, start: checkout.start, startSwitch: vi.fn(), startResume: vi.fn() }
  },
}))

import { useAuthStore } from "@/store/auth.store"
import { getEntitlementsApi } from "../../services/plans.api"
import { entitlements, publicPlans } from "../../testing"
import type { PlanAudience, PublicPlans } from "../../types"
import PricingPage from "./PricingPage"

function page(plans: PublicPlans | null = publicPlans(), initialAudience: PlanAudience | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PricingPage plans={plans} initialAudience={initialAudience} />
    </QueryClientProvider>
  )
}

const button = (name: string | RegExp) => screen.getByRole("button", { name })
const pressed = (name: string | RegExp) => button(name).getAttribute("aria-pressed") === "true"

/** The cells of one row, Free first. */
function cells(feature: string | RegExp): HTMLElement[] {
  const row = screen.getByRole("row", { name: feature })
  return within(row).getAllByRole("cell")
}

/** The footer, in order: what a payment provider checks the site for. */
const FOOTER = [
  ["Terms", "/terms"],
  ["Privacy", "/privacy"],
  ["Payments & cancellation", "/refund-policy"],
  ["Shipping & delivery", "/shipping-policy"],
  ["Contact", "/contact"],
  ["About", "/about"],
]

function footerLinks() {
  const footer = screen.getByRole("navigation", { name: "Policies and contact" })
  return within(footer)
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")])
}

function signIn(state: Record<string, unknown>) {
  useAuthStore.setState({ isAuthenticated: true, ...state } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
  checkout.busy = false
  checkout.account = undefined
  vi.mocked(getEntitlementsApi).mockReturnValue(new Promise(() => undefined))
  useAuthStore.setState({
    isAuthenticated: false,
    actorType: "user",
    actorId: null,
    currentOrganization: null,
  } as never)
})

afterEach(cleanup)

describe("who it is for", () => {
  it("starts with players", () => {
    page()
    expect(screen.getByRole("heading", { level: 1, name: "Go Pro" })).toBeTruthy()
    expect(pressed("Players")).toBe(true)
    expect(screen.getByRole("heading", { name: "Player Pro" })).toBeTruthy()
    expect(screen.getByText("More room to show what you can do.")).toBeTruthy()
  })

  it("starts where the link says", () => {
    page(publicPlans(), "organization")
    expect(pressed("Clubs & academies")).toBe(true)
    expect(screen.getByRole("heading", { name: "Club Pro" })).toBeTruthy()
  })

  it("starts with clubs for somebody acting as one, and the link still wins", () => {
    signIn({ actorType: "organization", actorId: "org-1" })
    page()
    expect(pressed("Clubs & academies")).toBe(true)
    cleanup()

    page(publicPlans(), "person")
    expect(pressed("Players")).toBe(true)
  })

  it("switches, and puts it in the address without scrolling", () => {
    page()
    fireEvent.click(button("Clubs & academies"))

    expect(nav.replace).toHaveBeenCalledWith("/pricing?for=club", { scroll: false })
    expect(screen.getByRole("heading", { name: "Club Pro" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "Player Pro" })).toBeNull()

    fireEvent.click(button("Players"))
    expect(nav.replace).toHaveBeenLastCalledWith("/pricing?for=player", { scroll: false })
  })

  it("has both toggles as labelled groups", () => {
    page()
    expect(screen.getByRole("group", { name: "Who the plan is for" })).toBeTruthy()
    expect(screen.getByRole("group", { name: "How often you pay" })).toBeTruthy()
  })
})

describe("the price", () => {
  it("is yearly first, with what it saves, and monthly one tap away", () => {
    page()
    expect(pressed("Yearly · save 32%")).toBe(true)
    expect(pressed("Monthly")).toBe(false)
    expect(screen.getByText("₹799")).toBeTruthy()
    expect(screen.getByText("/year")).toBeTruthy()
    expect(screen.getByText("₹67 a month, billed once a year")).toBeTruthy()

    fireEvent.click(button("Monthly"))
    expect(pressed("Monthly")).toBe(true)
    expect(screen.getByText("₹99")).toBeTruthy()
    expect(screen.getByText("/month")).toBeTruthy()
    expect(screen.queryByText(/billed once a year/)).toBeNull()
  })

  it("is in rupees with the Indian grouping", () => {
    page(publicPlans(), "organization")
    expect(screen.getByText("₹7,999")).toBeTruthy()
    fireEvent.click(button("Monthly"))
    expect(screen.getByText("₹999")).toBeTruthy()
  })

  it("keeps the period when the audience changes", () => {
    page()
    fireEvent.click(button("Monthly"))
    fireEvent.click(button("Clubs & academies"))
    expect(screen.getByText("₹999")).toBeTruthy()
  })

  it.each(["month", "year"] as const)("has no period toggle with only a %s price", (interval) => {
    const plans = publicPlans()
    const pro = plans.plans.person[1]
    plans.plans.person[1] = {
      ...pro,
      prices: pro.prices.filter((price) => price.interval === interval),
    }
    page(plans)
    expect(screen.queryByRole("group", { name: "How often you pay" })).toBeNull()
    expect(screen.getByText(interval === "month" ? "₹99" : "₹799")).toBeTruthy()
  })
})

describe("the button", () => {
  const OWNER = { id: "org-1", name: "Kannur FA", my_permissions: ["billing.manage"] }

  it("waits for payments", () => {
    page()
    expect((button("Coming soon") as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText("Payments open soon.")).toBeTruthy()
  })

  it("signed out, Go Pro signs in first and comes back to these plans", () => {
    page(publicPlans({ subscriptions_open: true }), "organization")
    const link = screen.getByRole("link", { name: "Go Pro" })
    expect(link.getAttribute("href")).toBe("/auth?next=%2Fpricing%3Ffor%3Dclub")
    expect(checkout.start).not.toHaveBeenCalled()
  })

  it("signed in as the right account, Go Pro opens checkout for the chosen interval", () => {
    signIn({ actorType: "user", actorId: null, user: { id: "user-1", username: "asha" } })
    page(publicPlans({ subscriptions_open: true }))
    fireEvent.click(button("Go Pro"))
    expect(checkout.start).toHaveBeenCalledWith("player_pro", "year")
    expect(checkout.account).toEqual({ kind: "person" })

    fireEvent.click(button("Monthly"))
    fireEvent.click(button("Go Pro"))
    expect(checkout.start).toHaveBeenLastCalledWith("player_pro", "month")
  })

  it("a club's owner buys Club Pro as the club", () => {
    signIn({ actorType: "organization", actorId: "org-1", currentOrganization: OWNER })
    page(publicPlans({ subscriptions_open: true }))
    fireEvent.click(button("Go Pro"))
    expect(checkout.start).toHaveBeenCalledWith("club_pro", "year")
    expect(checkout.account).toEqual({ kind: "organization", orgId: "org-1" })
  })

  it("says it is busy while the payment window opens", () => {
    checkout.busy = true
    signIn({ actorType: "user", actorId: null })
    page(publicPlans({ subscriptions_open: true }))
    const busy = button("Opening payment…") as HTMLButtonElement
    expect(busy.disabled).toBe(true)
  })

  it("signed in as the other kind of account, says which one buys it", () => {
    signIn({ actorType: "user", actorId: null })
    page(publicPlans({ subscriptions_open: true }), "organization")
    expect(screen.getByText("Switch to your club's account to buy Club Pro.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Go Pro" })).toBeNull()

    cleanup()
    signIn({ actorType: "organization", actorId: "org-1", currentOrganization: OWNER })
    page(publicPlans({ subscriptions_open: true }), "person")
    expect(screen.getByText("Switch to your personal account to buy Player Pro.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Go Pro" })).toBeNull()
  })

  it("is an owner's: a member without billing.manage is told so", () => {
    signIn({
      actorType: "organization",
      actorId: "org-1",
      currentOrganization: { id: "org-1", my_permissions: ["members.view"] },
    })
    page(publicPlans({ subscriptions_open: true }))
    expect(screen.getByText("Only an owner can change the plan.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Go Pro|Coming soon/ })).toBeNull()
  })

  it("already on this plan, says so and leads to Billing", async () => {
    vi.mocked(getEntitlementsApi).mockResolvedValue(
      entitlements({
        account: { type: "organization", id: "org-1" },
        plan: { key: "club_pro", name: "Club Pro", tier: "pro", is_default: false },
      })
    )
    signIn({ actorType: "organization", actorId: "org-1", currentOrganization: OWNER })
    page(publicPlans({ subscriptions_open: true }))
    await waitFor(() => expect(screen.getByText("You’re on Club Pro")).toBeTruthy())
    const link = screen.getByRole("link", { name: "Go to Billing" })
    expect(link.getAttribute("href")).toBe("/organization/admin/org-1/billing")
    expect(screen.queryByRole("button", { name: "Go Pro" })).toBeNull()
  })

  it("subscriptions closed: Coming soon, signed in or not", () => {
    signIn({ actorType: "user", actorId: null })
    page(publicPlans({ subscriptions_open: false }))
    expect((button("Coming soon") as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole("button", { name: "Go Pro" })).toBeNull()
  })
})

describe("the table", () => {
  it("shows a number, a tick, a dash and the founder's own words", () => {
    page()
    expect(cells(/Highlight videos/).map((cell) => cell.textContent)).toEqual(["10", "30"])
    expect(cells(/Who viewed your profile/).map((cell) => cell.textContent)).toEqual([
      "Count only",
      "Full list",
    ])

    const [free, pro] = cells(/Pro badge/)
    expect(within(free).getByRole("img", { name: "Not included" })).toBeTruthy()
    expect(within(pro).getByRole("img", { name: "Included" })).toBeTruthy()
  })

  it("shows no limit in words, and none as not included", () => {
    page(publicPlans(), "organization")
    expect(cells(/Active trials/).map((cell) => cell.textContent)).toEqual(["2", "No limit"])
    cleanup()

    page()
    const [free, pro] = cells(/Boost credits/)
    expect(within(free).getByRole("img", { name: "Not included" })).toBeTruthy()
    expect(pro.textContent).toBe("50")
  })

  it("marks what isn't built yet, and nothing else", () => {
    page()
    const designs = screen.getByRole("row", { name: /CV designs/ })
    expect(within(designs).getByText("Soon")).toBeTruthy()
    expect(screen.getAllByText("Soon")).toHaveLength(3)
    expect(within(screen.getByRole("row", { name: /Pro badge/ })).queryByText("Soon")).toBeNull()
  })

  it("is a real table, in the server's order, that the keyboard can scroll", () => {
    page()
    expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Feature",
      "Free",
      "Player Pro",
    ])
    expect(
      screen.getAllByRole("rowheader").map((th) => th.textContent?.replace("Soon", ""))
    ).toEqual([
      "Highlight videos",
      "CV designs + PDF",
      "Who viewed your profile",
      "Boost credits every month",
      "Pro badge",
    ])
    expect(
      screen.getByRole("region", { name: "Free and Player Pro compared" }).getAttribute("tabindex")
    ).toBe("0")
  })
})

describe("around it", () => {
  it("says what is always free, what paying never buys, and the answers", () => {
    page()
    expect(screen.getByText("Apply to any trial")).toBeTruthy()
    expect(screen.getByText("Join clubs and squads")).toBeTruthy()
    expect(screen.getByText(/Paying never changes where you rank in search/)).toBeTruthy()

    const questions = document.querySelectorAll("details")
    expect(questions).toHaveLength(3)
    expect(questions[2].textContent).toContain("Payments aren't refundable.")
    expect(footerLinks()).toEqual(FOOTER)
  })

  it.each([
    ["the plans aren't shown yet", publicPlans({ pricing_visible: false, plans: { person: [], organization: [] } })],
    ["the server had no answer", null],
  ])("is the hero and the free list while %s", (_name, plans) => {
    page(plans)
    expect(screen.getByRole("heading", { level: 1, name: "Go Pro" })).toBeTruthy()
    expect(screen.getByText("Pro plans are coming soon.")).toBeTruthy()
    expect(screen.getByText("Apply to any trial")).toBeTruthy()

    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.queryByRole("table")).toBeNull()
    expect(screen.queryByText(/Paying never changes/)).toBeNull()
    expect(document.querySelector("details")).toBeNull()
    // The policies are on this version too: a reviewer may read the site first.
    expect(footerLinks()).toEqual(FOOTER)
  })
})
