// @vitest-environment jsdom
/**
 * The line above the notifications list about the accounts this page does NOT
 * show, and where Switch lands.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  others: undefined as unknown,
  toUser: vi.fn(),
  toOrganization: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("../../hooks/useNotificationQueries", () => ({
  useUnreadCount: () => ({ data: { count: 5, other_accounts: mocks.others } }),
}))
vi.mock("@/shared/hooks/useSwitchAccount", () => ({
  useSwitchAccount: () => ({ toUser: mocks.toUser, toOrganization: mocks.toOrganization }),
}))

import OtherAccountsBanner from "./OtherAccountsBanner"

const org = (id: string, name: string, unread: number) => ({ kind: "organization", id, name, username: id, unread })
const person = (unread: number) => ({ kind: "user", id: "u1", name: "Priya", username: "priya", unread })

beforeEach(() => {
  mocks.others = undefined
  mocks.toUser.mockReset()
  mocks.toOrganization.mockReset()
})

afterEach(cleanup)

describe("OtherAccountsBanner", () => {
  it.each([
    ["an older server that doesn't say", undefined],
    ["no other account", []],
    ["nothing unread in them", [org("org-1", "Kannur FC", 0)]],
  ])("is nothing with %s", (_, others) => {
    mocks.others = others
    expect(render(<OtherAccountsBanner />).container.innerHTML).toBe("")
  })

  it("names the club with something waiting, and Switch opens ITS notifications", () => {
    mocks.others = [org("org-1", "Kannur FC", 2), org("org-2", "Quiet FC", 0)]
    render(<OtherAccountsBanner />)

    expect(screen.getAllByRole("listitem")).toHaveLength(1)
    expect(screen.getByText("2 new for Kannur FC")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Switch to Kannur FC" }))
    expect(mocks.toOrganization).toHaveBeenCalledWith("org-1", "/organization/admin/org-1/notifications")
  })

  it("as a club, points back at the personal account", () => {
    mocks.others = [person(3)]
    render(<OtherAccountsBanner />)

    expect(screen.getByText("3 new on your personal account")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Switch to your personal account" }))
    expect(mocks.toUser).toHaveBeenCalledWith("/notifications")
  })
})
