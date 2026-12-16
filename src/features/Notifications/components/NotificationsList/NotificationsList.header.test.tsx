// @vitest-environment jsdom
/**
 * The header on a small phone. The title, "Mark all read" and the push toggle
 * shared one row that could not wrap, so at 320–390px they ran into each other.
 * jsdom has no layout: what is pinned is the structure (the title beside ONE
 * group of actions, every label always there) and the CSS that lets both wrap.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import NotificationsList from "./NotificationsList"
import styles from "./NotificationsList.module.css"

const mocks = vi.hoisted(() => ({ rows: [] as unknown[] }))

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => null }))
vi.mock("@/features/career/components/CareerAddPromptSheet/CareerAddPromptSheet", () => ({ default: () => null }))
vi.mock("../NotificationBell/NotificationBell", () => ({
  default: ({ showLabel }: { showLabel?: boolean }) => <button>{showLabel ? "Push on" : ""}</button>,
}))
vi.mock("../OtherAccountsBanner/OtherAccountsBanner", () => ({ default: () => <p>2 new for Dream FC</p> }))
vi.mock("../../hooks/useNotificationQueries", () => ({
  useNotifications: () => ({
    data: { pages: [{ results: mocks.rows }] },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
  useMarkNotificationRead: () => ({ mutate: vi.fn() }),
  useMarkAllRead: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock("@/features/orgMembers/components/OrgInviteActions/OrgInviteActions", () => ({ default: () => null }))
vi.mock("@/features/squads/components/SquadInviteActions/SquadInviteActions", () => ({ default: () => null }))

const unread = {
  id: "n1",
  type: "follow",
  text: "Asha followed you",
  actors: [{ id: "u1", name: "Asha", username: "asha", avatar: "", type: "user" }],
  others_count: 0,
  is_read: false,
  created_at: "2026-11-01T00:00:00Z",
  url: "/profile/asha",
  actor_type: "user",
  recipient_type: "user",
  post: null,
  comment: null,
  data: {},
}

beforeEach(() => {
  mocks.rows = [unread]
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    }
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const header = () => screen.getByRole("heading", { level: 1 }).parentElement!

describe("the notifications header", () => {
  it("is the title beside one group holding both controls, labels and all", () => {
    render(<NotificationsList />)

    const [title, actions, ...rest] = Array.from(header().children)
    expect(title.textContent).toBe("Notifications")
    expect(actions.className).toBe(styles.headerActions)
    expect(rest).toEqual([])
    expect(Array.from(actions.children).map((child) => child.textContent)).toEqual(["Mark all read", "Push on"])
    // The other accounts' strip is under the header, not squeezed into it.
    expect(header().nextElementSibling?.textContent).toBe("2 new for Dream FC")
  })

  it("has only the push toggle once everything is read", () => {
    mocks.rows = [{ ...unread, is_read: true }]
    render(<NotificationsList />)

    expect(header().textContent).toBe("NotificationsPush on")
  })

  it("wraps rather than overlaps, and never hides or squeezes a label", () => {
    const css = readFileSync(join(__dirname, "NotificationsList.module.css"), "utf8")
    const rule = (name: string) => css.match(new RegExp(`\\n\\.${name}\\s*\\{([^}]*)\\}`))?.[1] ?? ""

    expect(rule("header")).toMatch(/flex-wrap:\s*wrap/)
    expect(rule("headerActions")).toMatch(/flex-wrap:\s*wrap/)
    expect(rule("markAllBtn")).toMatch(/flex-shrink:\s*0/)
    expect(css).not.toMatch(/markAllLabel/)
  })
})
