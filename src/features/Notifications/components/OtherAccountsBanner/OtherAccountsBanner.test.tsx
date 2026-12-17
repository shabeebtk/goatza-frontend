// @vitest-environment jsdom
/**
 * The "Other accounts" row above the notifications list: a round avatar for
 * each account this page does NOT show that has something unread, with its
 * count; five at most, then "+N" for the account switcher; nothing at all
 * when the other inboxes are read. A tap lands on THAT account's
 * notifications.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

const mocks = vi.hoisted(() => ({
  others: undefined as unknown,
  toUser: vi.fn(),
  toOrganization: vi.fn(),
  openAccountSwitcher: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("../../hooks/useNotificationQueries", () => ({
  useUnreadCount: () => ({ data: { count: 5, other_accounts: mocks.others } }),
}))
vi.mock("@/shared/hooks/useSwitchAccount", () => ({
  useSwitchAccount: () => ({ toUser: mocks.toUser, toOrganization: mocks.toOrganization }),
}))
vi.mock("@/shared/components/layout/AccountSwitcher/accountSwitcherRequest", () => ({
  openAccountSwitcher: mocks.openAccountSwitcher,
}))

import OtherAccountsBanner from "./OtherAccountsBanner"

const org = (id: string, name: string, unread: number) => ({ kind: "organization", id, name, username: id, unread })
const person = (unread: number) => ({ kind: "user", id: "u1", name: "Priya", username: "priya", unread })

/** The number drawn on an avatar's badge, after the avatar (aria-hidden: the button's name says it). */
const badgeOf = (button: HTMLElement) => {
  const badge = button.lastElementChild
  expect(badge?.getAttribute("aria-hidden")).toBe("true")
  return badge?.textContent
}

beforeEach(() => {
  mocks.others = undefined
  mocks.toUser.mockReset()
  mocks.toOrganization.mockReset()
  mocks.openAccountSwitcher.mockReset()
  useAuthStore.setState({ user: { id: "u1", role: "org_user", name: "Priya Nair" } } as never)
})

afterEach(cleanup)

describe("OtherAccountsBanner", () => {
  it.each([
    ["an older server that doesn't say", undefined],
    ["no other account", []],
    ["nothing unread in them", [org("org-1", "Kannur FC", 0), person(0)]],
  ])("is nothing with %s", (_, others) => {
    mocks.others = others
    expect(render(<OtherAccountsBanner />).container.innerHTML).toBe("")
  })

  it("draws the club with something waiting, with its count, and a tap opens ITS notifications", () => {
    mocks.others = [org("org-1", "Kannur FC", 2), org("org-2", "Quiet FC", 0)]
    render(<OtherAccountsBanner />)

    expect(screen.getByRole("group", { name: "Other accounts" })).toBeTruthy()
    // The quiet club is left out.
    expect(screen.getAllByRole("listitem")).toHaveLength(1)
    const club = screen.getByRole("button", { name: "2 new for Kannur FC. Switch to Kannur FC" })
    expect(badgeOf(club)).toBe("2")

    fireEvent.click(club)
    expect(mocks.toOrganization).toHaveBeenCalledWith("org-1", "/organization/admin/org-1/notifications")
  })

  it("as a club, points back at the personal account", () => {
    mocks.others = [person(3)]
    render(<OtherAccountsBanner />)

    const me = screen.getByRole("button", {
      name: "3 new on your personal account. Switch to your personal account",
    })
    expect(badgeOf(me)).toBe("3")
    fireEvent.click(me)
    expect(mocks.toUser).toHaveBeenCalledWith("/notifications")
  })

  it("caps a badge at 99+, while the name still says the real number", () => {
    mocks.others = [org("org-1", "Kannur FC", 150)]
    render(<OtherAccountsBanner />)

    const club = screen.getByRole("button", { name: "150 new for Kannur FC. Switch to Kannur FC" })
    expect(badgeOf(club)).toBe("99+")
  })

  it("shows five avatars, then +N for the rest, which opens the account switcher", () => {
    mocks.others = [
      person(1),
      org("org-1", "One FC", 1),
      org("org-quiet", "Quiet FC", 0),
      org("org-2", "Two FC", 2),
      org("org-3", "Three FC", 3),
      org("org-4", "Four FC", 4),
      org("org-5", "Five FC", 5),
      org("org-6", "Six FC", 6),
    ]
    render(<OtherAccountsBanner />)

    // Seven with something unread (the quiet one is not counted): five + "+2".
    const items = screen.getAllByRole("listitem")
    expect(items).toHaveLength(6)
    expect(within(items[4]).getByRole("button").getAttribute("aria-label")).toMatch(/Four FC$/)
    expect(screen.queryByRole("button", { name: /Five FC/ })).toBeNull()

    const more = screen.getByRole("button", {
      name: "2 more accounts with new notifications. Open the account switcher",
    })
    expect(more.textContent).toBe("+2")
    fireEvent.click(more)
    expect(mocks.openAccountSwitcher).toHaveBeenCalledTimes(1)
    expect(mocks.toOrganization).not.toHaveBeenCalled()
  })

  it("has no +N with exactly five", () => {
    mocks.others = [1, 2, 3, 4, 5].map((n) => org(`org-${n}`, `Club ${n}`, n))
    render(<OtherAccountsBanner />)

    expect(screen.getAllByRole("listitem")).toHaveLength(5)
    expect(screen.queryByText(/^\+/)).toBeNull()
  })
})
