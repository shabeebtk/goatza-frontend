// @vitest-environment jsdom
/**
 * "Your pages" on Home: the clubs a person runs with what is waiting in each,
 * the way to make one for somebody who signed up to run one, and nothing for
 * anybody else.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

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

beforeEach(() => {
  mocks.organizations = undefined
  mocks.others = []
  mocks.toOrganization.mockReset()
})

afterEach(cleanup)

describe("YourPagesCard", () => {
  it("lists each page with its type, role and unread count, for any role", () => {
    as("player")
    mocks.organizations = [CLUB, ACADEMY]
    mocks.others = [
      { kind: "organization", id: "org-1", name: "Kannur FC", username: "kannurfc", unread: 12 },
      { kind: "organization", id: "org-2", name: "Calicut Academy", username: "calicut", unread: 0 },
    ]
    render(<YourPagesCard />)

    expect(screen.getByRole("heading", { name: "Your pages" })).toBeTruthy()
    const [club, academy] = screen.getAllByRole("listitem")
    expect(within(club).getByText("Club · Owner")).toBeTruthy()
    expect(within(club).getByText("9+")).toBeTruthy()
    expect(within(club).getByText("12 unread notifications")).toBeTruthy()
    expect(within(academy).getByText("Academy · Coach")).toBeTruthy()
    expect(within(academy).queryByText(/unread/)).toBeNull()
  })

  it("Switch acts as that page", () => {
    as("org_user")
    mocks.organizations = [CLUB, ACADEMY]
    render(<YourPagesCard />)

    fireEvent.click(screen.getByRole("button", { name: "Switch to Calicut Academy" }))
    expect(mocks.toOrganization).toHaveBeenCalledWith("org-2")
  })

  it("offers to make one to somebody who signed up to run a club", () => {
    as("org_user")
    mocks.organizations = []
    render(<YourPagesCard />)

    expect(screen.getByRole("heading", { name: "Set up your club or academy page" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Create your club page" }).getAttribute("href")).toBe(
      "/organization/create"
    )
  })

  it("is nothing for a player with no page", () => {
    as("player")
    mocks.organizations = []
    expect(render(<YourPagesCard />).container.innerHTML).toBe("")
  })

  it("is nothing until the list is known, so the offer never flashes", () => {
    as("org_user")
    expect(render(<YourPagesCard />).container.innerHTML).toBe("")
  })
})
