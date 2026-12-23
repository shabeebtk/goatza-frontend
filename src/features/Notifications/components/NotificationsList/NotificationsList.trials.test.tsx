// @vitest-environment jsdom
/**
 * trial_match (from the club) and trial_digest (from Goatza, no actor): the
 * server's own text, their icons, and the server's url.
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
  created_at: "2026-11-27T13:00:00Z",
  actor_type: "organization",
  recipient_type: "user",
  post: null,
  comment: null,
} as const

const match = {
  ...base,
  id: "n1",
  type: "trial_match",
  text: "New trial for you — U17 Open Trial · Kochi FC · Striker · 12 km · U17",
  actors: [{ id: "org-1", name: "Kochi FC", username: "kochifc", avatar: "https://media.example.com/kochi.webp", type: "organization" }],
  url: "/recruitments/rec-1",
  recruitment: { id: "rec-1", title: "U17 Open Trial", status: "active" },
  data: { recruitment_id: "rec-1", recruitment_title: "U17 Open Trial", reasons_line: "Striker · 12 km · U17" },
} as unknown as Notification

const digest = {
  ...base,
  id: "n2",
  type: "trial_digest",
  actor_type: "user",
  text: "3 new trials match you: U17 Open Trial — Kochi FC, and 2 more",
  actors: [],
  url: "/recruitments/recommended",
  recruitment: null,
  data: { count: 3, recruitment_ids: ["rec-1", "rec-2", "rec-3"], first_title: "U17 Open Trial", first_club: "Kochi FC" },
} as unknown as Notification

beforeEach(() => {
  mocks.rows = [match, digest]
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

describe("Trial alert rows", () => {
  it("trial_match: the club's logo, the whistle, the server's text and its url", () => {
    const { container } = render(<NotificationsList />)

    const text = screen.getByText(match.text)
    const row = text.closest("a") as HTMLElement
    expect(row.getAttribute("href")).toBe("/recruitments/rec-1")
    expect(row.querySelector('[data-src="https://media.example.com/kochi.webp"]')).toBeTruthy()
    expect(container.querySelector('[data-icon="mdi:whistle"]')).toBeTruthy()
  })

  it("trial_digest: from Goatza like publication_failed, with the list icon and the server's url", () => {
    render(<NotificationsList />)

    const row = screen.getByText(digest.text).closest("a") as HTMLElement
    expect(row.getAttribute("href")).toBe("/recruitments/recommended")
    // From Goatza: the type tile with the list icon, not the G logo.
    const tile = row.querySelector("[data-testid='notif-type-tile']")
    expect(tile?.querySelector('[data-icon="mdi:format-list-bulleted-square"]')).toBeTruthy()
    expect(row.querySelector('[data-src="/brand/goatza-logo.svg"]')).toBeNull()
  })
})

describe("Match result reminder", () => {
  it("comes from Goatza and opens the match to add its result", () => {
    mocks.rows = [
      {
        ...base,
        id: "n3",
        type: "match_result_reminder",
        actor_type: "user",
        text: "How did it go against Riverside FC? Add the result.",
        actors: [],
        url: "/matches?log=match-1",
        recruitment: null,
        data: { match_id: "match-1", opponent_name: "Riverside FC", date: "2026-05-09" },
      },
    ]
    const { container } = render(<NotificationsList />)

    const row = screen.getByText(/How did it go against Riverside FC/).closest("a") as HTMLElement
    expect(row.getAttribute("href")).toBe("/matches?log=match-1")
    expect(container.querySelector('[data-icon="mdi:scoreboard-outline"]')).toBeTruthy()
  })
})
