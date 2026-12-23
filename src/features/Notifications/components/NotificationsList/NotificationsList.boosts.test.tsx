// @vitest-environment jsdom
/**
 * The boost notifications: promoted_trial (from the club, a megaphone, its text
 * says Promoted), boost_ended (a chart) and boost_stopped (a pause icon), from
 * Goatza for a person's own boost and from the club for a club's. The server's
 * text and url.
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

const base = {
  others_count: 0,
  is_read: false,
  created_at: "2026-11-30T13:00:00Z",
  recipient_type: "user",
  post: null,
  comment: null,
  recruitment: null,
} as const

const club = { id: "org-1", name: "Kochi FC", username: "kochifc", avatar: "https://media.example.com/kochi.webp", type: "organization" }

const promoted = {
  ...base,
  id: "n1",
  type: "promoted_trial",
  actor_type: "organization",
  text: "Trial near you — U17 Open Trial · Kochi FC · Promoted · Striker · 12 km",
  actors: [club],
  url: "/recruitments/rec-1",
  data: { recruitment_id: "rec-1", recruitment_title: "U17 Open Trial", reasons_line: "Striker · 12 km", boost_id: "b1" },
} as unknown as Notification

const ended = {
  ...base,
  id: "n2",
  type: "boost_ended",
  actor_type: "user",
  text: "Your boost has ended · Match day · 80 people reached · 9 taps",
  actors: [],
  url: "/settings/boosts/b2",
  data: { boost_id: "b2", title: "Match day", reach: 80, taps: 9 },
} as unknown as Notification

const stopped = {
  ...base,
  id: "n3",
  type: "boost_stopped",
  actor_type: "organization",
  text: "Your boost was stopped · This trial is full. 257 credits are back in your wallet.",
  actors: [club],
  url: "/organization/admin/org-1/boosts/b3",
  data: { boost_id: "b3", title: "U17", reason_sentence: "This trial is full.", refunded: 257 },
} as unknown as Notification

beforeEach(() => {
  mocks.rows = [promoted, ended, stopped]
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

describe("Boost rows", () => {
  it("promoted_trial: the club, a megaphone, the word Promoted and the trial", () => {
    const { container } = render(<NotificationsList />)
    const row = screen.getByText(promoted.text).closest("a") as HTMLElement
    expect(row.getAttribute("href")).toBe("/recruitments/rec-1")
    expect(row.textContent).toContain("Promoted")
    expect(row.querySelector('[data-src="https://media.example.com/kochi.webp"]')).toBeTruthy()
    expect(container.querySelector('[data-icon="mdi:bullhorn-outline"]')).toBeTruthy()
  })

  it("boost_ended: from Goatza for a person's own boost, a chart, its results", () => {
    render(<NotificationsList />)
    const row = screen.getByText(ended.text).closest("a") as HTMLElement
    expect(row.getAttribute("href")).toBe("/settings/boosts/b2")
    // From Goatza: the type tile with the chart icon, not the G logo.
    const tile = row.querySelector("[data-testid='notif-type-tile']")
    expect(tile?.querySelector('[data-icon="mdi:chart-bar"]')).toBeTruthy()
    expect(row.querySelector('[data-src="/brand/goatza-logo.svg"]')).toBeNull()
  })

  it("boost_stopped: from the club for a club's boost, a pause icon, its results", () => {
    const { container } = render(<NotificationsList />)
    const row = screen.getByText(stopped.text).closest("a") as HTMLElement
    expect(row.getAttribute("href")).toBe("/organization/admin/org-1/boosts/b3")
    expect(row.querySelector('[data-src="https://media.example.com/kochi.webp"]')).toBeTruthy()
    expect(container.querySelector('[data-icon="mdi:pause-circle-outline"]')).toBeTruthy()
  })
})
