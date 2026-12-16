// @vitest-environment jsdom
/**
 * badge_earned: from Goatza (nobody gave it: the player did), the server's own
 * text and url, the badge's own icon (data.icon) on the brand colour, and
 * mdi:medal when the payload carries no icon.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Notification } from "../../services/notifications.api"
import NotificationsList from "./NotificationsList"

const mocks = vi.hoisted(() => ({
  rows: [] as unknown[],
}))

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("@iconify/react", () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({
  default: ({ src }: { src?: string }) => <span data-src={src} />,
}))
vi.mock("@/features/career/components/CareerAddPromptSheet/CareerAddPromptSheet", () => ({
  default: () => null,
}))
vi.mock("../NotificationBell/NotificationBell", () => ({ default: () => null }))
vi.mock("../OtherAccountsBanner/OtherAccountsBanner", () => ({ default: () => null }))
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

const earned = (id: string, text: string, data: Record<string, unknown>) =>
  ({
    id,
    type: "badge_earned",
    text,
    others_count: 0,
    is_read: false,
    created_at: "2026-12-08T09:00:00Z",
    actor_type: "user",
    recipient_type: "user",
    actors: [],
    post: null,
    comment: null,
    url: "/badges",
    recruitment: null,
    data,
  }) as unknown as Notification

const withIcon = earned("n1", "You earned Committed · Silver", {
  badge_key: "committed",
  name: "Committed",
  tier: "silver",
  icon: "mdi:calendar-check",
})
const withoutIcon = earned("n2", "You earned Early bird · Bronze", { badge_key: "early", name: "Early bird", tier: "bronze" })

/** The round type badge on the avatar: the span whose background is the type's colour. */
const badgeOf = (row: HTMLElement, icon: string) =>
  row.querySelector(`[data-icon="${icon}"]`)?.closest("span[style]") as HTMLElement | null

beforeEach(() => {
  mocks.rows = [withIcon, withoutIcon]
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

describe("Badge earned rows", () => {
  it("from Goatza, the server's text and url, the badge's own icon on the brand colour", () => {
    render(<NotificationsList />)

    const row = screen.getByText(withIcon.text).closest("a") as HTMLElement
    expect(row.getAttribute("href")).toBe("/badges")
    expect(row.querySelector('[data-src="/brand/goatza-logo.svg"]')).toBeTruthy()
    expect(row.querySelector('[data-icon="mdi:calendar-check"]')).toBeTruthy()
    expect(row.querySelector('[data-icon="mdi:medal"]')).toBeNull()
    expect(badgeOf(row, "mdi:calendar-check")?.getAttribute("style")).toContain("var(--color-brand)")
  })

  it("falls back to the medal when the payload has no icon", () => {
    render(<NotificationsList />)

    const row = screen.getByText(withoutIcon.text).closest("a") as HTMLElement
    expect(row.querySelector('[data-src="/brand/goatza-logo.svg"]')).toBeTruthy()
    expect(row.querySelector('[data-icon="mdi:medal"]')).toBeTruthy()
  })
})
