// @vitest-environment jsdom
/**
 * My applications → the trial date on the card.
 *
 * `event_date` is an INSTANT; it used to go through formatSessionDate (which
 * only takes a "YYYY-MM-DD" day) and came out as the raw ISO string for a
 * trial with no session. It now reads in the trial's zone, like
 * RecruitmentCard. A picked session's date still wins and is unchanged.
 */

import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import type { MyApplicationListItem } from "../../services/recruitments.api"
import ApplicationCard from "./ApplicationCard"

vi.mock("@/core/api/axios", () => ({ default: { get: vi.fn() } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span /> }))
vi.mock("../AnnouncementList/AnnouncementList", () => ({ default: () => null }))
vi.mock("../TrialFeedback/TrialFeedbackPrompt", () => ({ default: () => null }))
vi.mock("../ApplicationInsightsSheet/ApplicationInsightsSheet", () => ({ default: () => null }))
vi.mock("@/features/plans/hooks/usePlans", () => ({ useEntitlements: () => ({ data: undefined }) }))

const application = (overrides: Partial<MyApplicationListItem> = {}) =>
  ({
    id: "app-1",
    status: "applied",
    applied_at: "2026-11-10T10:00:00Z",
    updated_at: "2026-11-10T10:00:00Z",
    age_category: null,
    session: null,
    fee_paid: false,
    insights_locked: true,
    seen_by_club_at: null,
    recruitment: {
      id: "rec-1",
      title: "U17 Open Trial",
      recruitment_type: "open_trial",
      timezone: "Asia/Kolkata",
      // 23:59 on Fri 18 Dec in Kochi — the date-only sentinel.
      event_date: "2030-12-18T18:29:00Z",
      city: "Kochi",
      is_paid: false,
      cover_media: null,
      sport: { id: "s", name: "Football", icon_name: "mdi:soccer" },
      organization: { id: "org-1", name: "Kochi FC", username: "kochifc", logo: "" },
    },
    ...overrides,
  }) as unknown as MyApplicationListItem

beforeEach(() => {
  useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(cleanup)

describe("ApplicationCard trial date", () => {
  it("no session: the instant reads as a day in the trial's zone, never raw ISO", () => {
    const { container } = render(<ApplicationCard application={application()} />)
    const text = container.textContent ?? ""

    expect(text).toContain("Wed 18 Dec")
    expect(text).not.toContain("2030-12-18")
    expect(text).not.toContain("T18:29")
  })

  it("the zone is the trial's: 00:15 UTC on the 18th is 5:45 am on the 18th in Kochi", () => {
    const earlyUtc = application()
    ;(earlyUtc.recruitment as { event_date: string }).event_date = "2030-12-18T00:15:00Z"
    const { container } = render(<ApplicationCard application={earlyUtc} />)

    expect(container.textContent).toContain("Wed 18 Dec")
  })

  it("a picked session: its own day (and time) win, as before", () => {
    const { container } = render(
      <ApplicationCard
        application={application({
          session: {
            id: "s-1",
            title: "Kozhikode",
            date: "2030-12-21",
            start_time: "09:00:00",
            venue_name: "",
            venue_link: "",
            city: "Kozhikode",
          },
        })}
      />
    )
    const text = container.textContent ?? ""

    expect(text).toContain("Sat 21 Dec")
    expect(text).not.toContain("18 Dec")
    expect(text).not.toContain("2030-12-21")
  })

  it("no session and no event_date: no date line", () => {
    const bare = application()
    ;(bare.recruitment as { event_date: string | null }).event_date = null
    const { container } = render(<ApplicationCard application={bare} />)

    expect(container.textContent).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}\b/)
  })
})
