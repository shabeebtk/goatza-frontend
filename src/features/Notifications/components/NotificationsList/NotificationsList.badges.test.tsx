// @vitest-environment jsdom
/**
 * badge_earned: from Goatza (nobody gave it: the player did), the server's own
 * text and url, the badge's own icon (data.icon) on a TYPE TILE in the brand
 * colour (no G logo, no corner icon), and mdi:medal when the payload carries no
 * icon. A grouped row (badge_count ≥ 2) wears "×N" where the corner icon was.
 * The other Goatza-voiced rows get the same tile; a person's row keeps its
 * avatar and the corner icon.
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

const GOATZA_LOGO = '[data-src="/brand/goatza-logo.svg"]'
const tileOf = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-testid='notif-type-tile']")
const rowOf = (text: string) => screen.getByText(text).closest("a") as HTMLElement

/** Any other row, by type: the same shape as the badge rows. */
const row = (id: string, type: string, text: string, extra: Record<string, unknown> = {}) =>
  ({ ...earned(id, text, {}), type, url: "/somewhere", ...extra }) as unknown as Notification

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
  it("from Goatza, the server's text and url, the badge's own icon on a brand tile", () => {
    render(<NotificationsList />)

    const badge = rowOf(withIcon.text)
    expect(badge.getAttribute("href")).toBe("/badges")
    const tile = tileOf(badge)
    expect(tile).toBeTruthy()
    expect(tile?.getAttribute("aria-hidden")).toBe("true")
    expect(tile?.querySelector('[data-icon="mdi:calendar-check"]')).toBeTruthy()
    expect(tile?.getAttribute("style")).toContain("var(--color-brand)")
    expect(badge.querySelector('[data-icon="mdi:medal"]')).toBeNull()
    // No G logo and no corner icon: the tile IS the type icon.
    expect(badge.querySelector(GOATZA_LOGO)).toBeNull()
    expect(badge.querySelector("[data-testid='notif-type-icon']")).toBeNull()
  })

  it("falls back to the medal when the payload has no icon", () => {
    render(<NotificationsList />)

    const badge = rowOf(withoutIcon.text)
    expect(tileOf(badge)?.querySelector('[data-icon="mdi:medal"]')).toBeTruthy()
    expect(badge.querySelector(GOATZA_LOGO)).toBeNull()
  })

  it("a grouped row with badge_count 5 shows '×5'; a single badge shows no count", () => {
    const grouped = earned("n3", "You earned 5 badges · Committed · Silver, Early bird · Bronze and 3 more", {
      badge_key: "committed",
      name: "Committed",
      tier: "silver",
      icon: "mdi:calendar-check",
      badge_count: 5,
    })
    const single = earned("n4", "Badge earned · Ace · Bronze", { name: "Ace", tier: "bronze", badge_count: 1 })
    mocks.rows = [grouped, single]
    render(<NotificationsList />)

    const count = rowOf(grouped.text).querySelector("[data-testid='notif-count']")
    expect(count?.textContent).toBe("×5")
    expect(count?.getAttribute("aria-hidden")).toBe("true")
    expect(rowOf(single.text).querySelector("[data-testid='notif-count']")).toBeNull()
  })
})

describe("Rows from Goatza get a type tile", () => {
  it.each([
    ["training_reminder", "Time to train: Leg day at 6:00", "mdi:alarm"],
    ["trial_digest", "3 new trials match you", "mdi:format-list-bulleted-square"],
  ])("%s: a tile with its own icon, no G logo, no corner icon", (type, text, icon) => {
    mocks.rows = [row("t1", type, text)]
    render(<NotificationsList />)

    const goatza = rowOf(text)
    const tile = tileOf(goatza)
    expect(tile?.querySelector(`[data-icon="${icon}"]`)).toBeTruthy()
    expect(goatza.querySelector(GOATZA_LOGO)).toBeNull()
    expect(goatza.querySelector("[data-testid='notif-type-icon']")).toBeNull()
    expect(goatza.querySelector("[data-testid='notif-count']")).toBeNull()
  })

  it("a person's row keeps their avatar and the corner type icon", () => {
    const liked = row("p1", "like", "Asha liked your post", {
      actor_type: "user",
      actors: [{ id: "u2", type: "user", name: "Asha", username: "asha", avatar: "https://media.example.com/asha.webp" }],
    })
    mocks.rows = [liked]
    render(<NotificationsList />)

    const person = rowOf(liked.text)
    expect(person.querySelector('[data-src="https://media.example.com/asha.webp"]')).toBeTruthy()
    expect(person.querySelector("[data-testid='notif-type-icon']")).toBeTruthy()
    expect(tileOf(person)).toBeNull()
  })
})
