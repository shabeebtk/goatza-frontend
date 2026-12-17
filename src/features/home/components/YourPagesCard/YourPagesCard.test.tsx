// @vitest-environment jsdom
/**
 * "Your pages" on Home: only for club / academy management (org_user). With
 * pages it is a header that opens and closes (closed by default: one row of
 * avatars with their counts; open: each page with its type, role, count and
 * Switch), and the choice is remembered on the device. With none it is the
 * way to make one, always open. For anybody else, nothing.
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import { YOUR_PAGES_EXPANDED_KEY, resetYourPagesExpandedForTests } from "./yourPagesExpanded"

const mocks = vi.hoisted(() => ({
  organizations: undefined as unknown,
  others: undefined as unknown,
  toOrganization: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("@/features/organization/hooks/useOrganizations", () => ({
  useOrganizations: () => ({ data: mocks.organizations }),
}))
vi.mock("@/features/Notifications/hooks/useNotificationQueries", () => ({
  useUnreadCount: () => ({ data: { count: 0, other_accounts: mocks.others } }),
}))
vi.mock("@/shared/hooks/useSwitchAccount", () => ({
  useSwitchAccount: () => ({ toUser: vi.fn(), toOrganization: mocks.toOrganization }),
}))

import YourPagesCard from "./YourPagesCard"

const CLUB = { id: "org-1", name: "Kannur FC", username: "kannurfc", type: "club", logo: "", my_role: "owner" }
const ACADEMY = { id: "org-2", name: "Calicut Academy", username: "calicut", type: "academy", logo: "", my_role: "coach" }

const as = (role: string) => useAuthStore.setState({ user: { id: "u1", role } } as never)

/** The header's open / close button. Its name also carries the total unread. */
const toggle = () => screen.getByRole("button", { name: /^Your pages/ })
const list = () => screen.queryByText("Club · Owner")

beforeEach(() => {
  mocks.organizations = undefined
  mocks.others = []
  mocks.toOrganization.mockReset()
  // The open / closed choice is per device AND kept in memory for the visit:
  // each test starts as a fresh visit on a fresh device.
  window.localStorage.clear()
  resetYourPagesExpandedForTests()
})

afterEach(cleanup)

describe("YourPagesCard", () => {
  it.each(["player", "coach", "scout"])("is nothing for a %s, even one who is a member of a page", (role) => {
    as(role)
    mocks.organizations = [CLUB]
    expect(render(<YourPagesCard />).container.innerHTML).toBe("")
  })

  it("is nothing until the list is known, so the offer never flashes", () => {
    as("org_user")
    expect(render(<YourPagesCard />).container.innerHTML).toBe("")
  })

  it("is closed by default with pages: a row of avatars with their counts, no list", () => {
    as("org_user")
    mocks.organizations = [CLUB, ACADEMY]
    mocks.others = [
      { kind: "organization", id: "org-1", name: "Kannur FC", username: "kannurfc", unread: 120 },
      { kind: "organization", id: "org-2", name: "Calicut Academy", username: "calicut", unread: 0 },
    ]
    render(<YourPagesCard />)

    expect(screen.getByRole("heading", { name: /^Your pages/ })).toBeTruthy()
    expect(toggle().getAttribute("aria-expanded")).toBe("false")
    // The header carries the total, spoken as a sentence.
    expect(within(toggle()).getByText("120 unread notifications")).toBeTruthy()
    expect(list()).toBeNull()

    // One avatar per page; the count on the avatar uses the small-badge rule.
    const club = screen.getByRole("button", { name: "Switch to Kannur FC, 120 unread notifications" })
    expect(club.textContent).toContain("99+")
    const academy = screen.getByRole("button", { name: "Switch to Calicut Academy" })
    // Nothing waiting: no badge at all, not a "0".
    expect(academy.textContent).not.toMatch(/\d/)
  })

  it("an avatar in the closed row switches to that page", () => {
    as("org_user")
    mocks.organizations = [CLUB, ACADEMY]
    render(<YourPagesCard />)

    fireEvent.click(screen.getByRole("button", { name: "Switch to Calicut Academy" }))
    expect(mocks.toOrganization).toHaveBeenCalledWith("org-2")
  })

  it("opened, lists each page with its type, role and unread count", async () => {
    as("org_user")
    mocks.organizations = [CLUB, ACADEMY]
    mocks.others = [
      { kind: "organization", id: "org-1", name: "Kannur FC", username: "kannurfc", unread: 12 },
      { kind: "organization", id: "org-2", name: "Calicut Academy", username: "calicut", unread: 0 },
    ]
    render(<YourPagesCard />)

    fireEvent.click(toggle())

    expect(toggle().getAttribute("aria-expanded")).toBe("true")
    const club = screen.getByText("Club · Owner").closest("li") as HTMLElement
    expect(within(club).getByText("9+")).toBeTruthy()
    expect(within(club).getByText("12 unread notifications")).toBeTruthy()
    const academy = screen.getByText("Academy · Coach").closest("li") as HTMLElement
    expect(within(academy).queryByText(/unread/)).toBeNull()

    // The closed row leaves once its exit has played.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Switch to Kannur FC, 12 unread notifications" })).toBeNull()
    )
  })

  it("Switch in the open list acts as that page", () => {
    as("org_user")
    mocks.organizations = [CLUB, ACADEMY]
    render(<YourPagesCard />)
    fireEvent.click(toggle())

    const academy = screen.getByText("Academy · Coach").closest("li") as HTMLElement
    fireEvent.click(within(academy).getByRole("button", { name: "Switch to Calicut Academy" }))
    expect(mocks.toOrganization).toHaveBeenCalledWith("org-2")
  })

  it("remembers the choice on the device, and a new visit reads it back", async () => {
    as("org_user")
    mocks.organizations = [CLUB]
    const first = render(<YourPagesCard />)

    fireEvent.click(toggle())
    expect(window.localStorage.getItem(YOUR_PAGES_EXPANDED_KEY)).toBe("1")
    first.unmount()

    // A new visit: nothing in memory, only what the device kept.
    resetYourPagesExpandedForTests()
    const second = render(<YourPagesCard />)
    expect(toggle().getAttribute("aria-expanded")).toBe("true")
    expect(list()).toBeTruthy()

    fireEvent.click(toggle())
    expect(window.localStorage.getItem(YOUR_PAGES_EXPANDED_KEY)).toBe("0")
    await waitFor(() => expect(list()).toBeNull())
    second.unmount()

    resetYourPagesExpandedForTests()
    render(<YourPagesCard />)
    expect(toggle().getAttribute("aria-expanded")).toBe("false")
    expect(list()).toBeNull()
  })

  it("offers to make one to somebody who signed up to run a club, always open", () => {
    as("org_user")
    mocks.organizations = []
    // Even with the card closed on this device: there is nothing to close.
    window.localStorage.setItem(YOUR_PAGES_EXPANDED_KEY, "0")
    render(<YourPagesCard />)

    expect(screen.getByRole("heading", { name: "Set up your club or academy page" })).toBeTruthy()
    expect(screen.getByText("Post trials, manage applicants and squads")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Create your club page" }).getAttribute("href")).toBe(
      "/organization/create"
    )
    expect(screen.queryByRole("button", { expanded: false })).toBeNull()
  })
})
