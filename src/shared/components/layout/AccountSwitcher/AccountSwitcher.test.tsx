// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { AccountUnread } from "@/features/Notifications/otherAccounts"
import AccountSwitcher, { AccountSwitcherContent } from "./AccountSwitcher"

const mocks = vi.hoisted(() => ({ invites: [] as unknown[] | undefined, close: vi.fn() }))

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
  }: {
    href: string
    children: React.ReactNode
    onClick?: () => void
  }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault()
        onClick?.()
      }}
    >
      {children}
    </a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span /> }))
vi.mock("@/features/orgMembers/hooks/useOrgMembers", () => ({
  useMyInvites: () => ({ data: mocks.invites }),
}))

const renderSwitcher = (mode: "user" | "organization" = "user", unread?: AccountUnread) =>
  render(
    <AccountSwitcherContent
      mode={mode}
      styles={{}}
      actorType={mode}
      actorId={mode === "organization" ? "org-1" : null}
      organizations={[{ id: "org-1", name: "Dream FC" }] as never}
      user={{ id: "u1", username: "me", name: "Me" } as never}
      unread={unread}
      currentOrgId={mode === "organization" ? "org-1" : undefined}
      onClose={mocks.close}
      onSwitchToUser={vi.fn()}
      onSwitchToOrganization={vi.fn()}
      onLogout={vi.fn()}
    />
  )

beforeEach(() => {
  mocks.close.mockReset()
  mocks.invites = []
})

afterEach(cleanup)

describe("The Invitations row", () => {
  it("is absent with nothing to answer, or before the answer is in", () => {
    renderSwitcher()
    expect(screen.queryByText(/Invitations/)).toBeNull()
    cleanup()

    mocks.invites = undefined
    renderSwitcher()
    expect(screen.queryByText(/Invitations/)).toBeNull()
  })

  it("counts them and opens the notifications page", () => {
    mocks.invites = [{ id: "a" }, { id: "b" }]
    renderSwitcher()

    const row = screen.getByText("Invitations (2)").closest("a") as HTMLAnchorElement
    expect(row.getAttribute("href")).toBe("/notifications")

    fireEvent.click(row)
    expect(mocks.close).toHaveBeenCalled()
  })

  it("is there while acting as an org too, since invites are the person's", () => {
    mocks.invites = [{ id: "a" }]
    renderSwitcher("organization")

    expect(screen.getByText("Invitations (1)")).toBeTruthy()
  })
})

describe("Unread on the other accounts", () => {
  it("as the person: a count beside the club that has something waiting", () => {
    renderSwitcher("user", { personal: 0, organizations: { "org-1": 3 } })
    expect(screen.getByText("3 unread notifications")).toBeTruthy()
  })

  it("as the club: a count beside the personal account", () => {
    renderSwitcher("organization", { personal: 1, organizations: {} })
    expect(screen.getByText("1 unread notification")).toBeTruthy()
  })

  it("draws nothing at zero, or before the counts are in", () => {
    renderSwitcher("user", { personal: 0, organizations: { "org-1": 0 } })
    expect(screen.queryByText(/unread/)).toBeNull()
    cleanup()

    renderSwitcher("user")
    expect(screen.queryByText(/unread/)).toBeNull()
  })
})

describe("The desktop dropdown", () => {
  const renderDropdown = (openDropdown: boolean) =>
    render(
      <AccountSwitcher
        mode="user"
        styles={{}}
        actorType="user"
        actorId={null}
        organizations={[{ id: "org-1", name: "Dream FC" }] as never}
        user={{ id: "u1", username: "me", name: "Me" } as never}
        openDropdown={openDropdown}
        openSheet={false}
        onCloseDropdown={mocks.close}
        onCloseSheet={vi.fn()}
        onSwitchToUser={vi.fn()}
        onSwitchToOrganization={vi.fn()}
        onLogout={vi.fn()}
        enableSheet={false}
      />
    )

  it("closes on Escape, like any menu", () => {
    renderDropdown(true)
    expect(screen.getByRole("menu")).toBeTruthy()

    fireEvent.keyDown(document, { key: "Escape" })
    expect(mocks.close).toHaveBeenCalledTimes(1)
  })

  it("ignores Escape and other keys while closed, and other keys while open", () => {
    renderDropdown(false)
    fireEvent.keyDown(document, { key: "Escape" })
    cleanup()

    renderDropdown(true)
    fireEvent.keyDown(document, { key: "Enter" })
    expect(mocks.close).not.toHaveBeenCalled()
  })
})
