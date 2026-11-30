// @vitest-environment jsdom
/**
 * My applications → the card's "seen by club" line (Pro) and its Insights
 * button: locked opens the upgrade sheet without a request, unlocked opens the
 * insights sheet.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { entitlements } from "@/features/plans/testing"
import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"
import type { MyApplicationListItem } from "../../services/recruitments.api"
import ApplicationCard from "./ApplicationCard"

const mocks = vi.hoisted(() => ({ get: vi.fn(), entitlements: undefined as unknown }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span /> }))
vi.mock("../AnnouncementList/AnnouncementList", () => ({ default: () => null }))
vi.mock("../TrialFeedback/TrialFeedbackPrompt", () => ({ default: () => null }))
vi.mock("../ApplicationInsightsSheet/ApplicationInsightsSheet", () => ({
  default: ({ applicationId }: { applicationId: string }) => <div role="dialog">Insights for {applicationId}</div>,
}))
vi.mock("@/features/plans/hooks/usePlans", () => ({
  useEntitlements: () => ({ data: mocks.entitlements }),
}))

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
      event_date: "2030-07-12T18:29:59Z",
      city: "Kochi",
      is_paid: false,
      cover_media: null,
      sport: { id: "s", name: "Football", icon_name: "mdi:soccer" },
      organization: { id: "org-1", name: "Kochi FC", username: "kochifc", logo: "" },
    },
    ...overrides,
  }) as unknown as MyApplicationListItem

beforeEach(() => {
  mocks.get.mockReset()
  mocks.entitlements = entitlements({
    account: { type: "person", id: "user-1" },
    plan: { key: "player_free", name: "Free", tier: "free", is_default: true },
    features: [
      {
        key: "person.application_insights",
        name: "Application insights",
        kind: "switch",
        unit: "",
        available: true,
        enforced: true,
        enabled: false,
        limit: null,
        used: null,
        message: "Application insights are part of Player Pro.",
        upgrade: null,
      },
    ],
  })
  useUpgradeSheetStore.setState({ payload: null })
  useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(cleanup)

describe("ApplicationCard insights", () => {
  it("Pro: says when the club first opened it", () => {
    render(
      <ApplicationCard
        application={application({ insights_locked: false, seen_by_club_at: "2026-11-12T10:00:00Z" })}
      />
    )
    expect(screen.getByText(/Seen by club · 12 Nov/)).toBeTruthy()
  })

  it("Pro: says when it hasn't been opened yet", () => {
    render(<ApplicationCard application={application({ insights_locked: false })} />)
    expect(screen.getByText("Not opened yet")).toBeTruthy()
  })

  it("Free: no seen line; Insights carries PRO and opens the upgrade sheet without a request", () => {
    render(<ApplicationCard application={application()} />)

    expect(screen.queryByText(/Seen by club/)).toBeNull()
    expect(screen.queryByText("Not opened yet")).toBeNull()

    const button = screen.getByRole("button", { name: /Insights/ })
    expect(button.textContent).toContain("PRO")
    fireEvent.click(button)

    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.application_insights")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it("unlocked: Insights opens the sheet", () => {
    render(<ApplicationCard application={application({ insights_locked: false })} />)

    const button = screen.getByRole("button", { name: /Insights/ })
    expect(button.textContent).not.toContain("PRO")
    fireEvent.click(button)

    expect(screen.getByRole("dialog").textContent).toBe("Insights for app-1")
    expect(useUpgradeSheetStore.getState().payload).toBeNull()
  })

  it("a removed application has neither", () => {
    const removed = application({ insights_locked: false, seen_by_club_at: "2026-11-12T10:00:00Z" })
    ;(removed.recruitment as { is_removed?: boolean }).is_removed = true
    render(<ApplicationCard application={removed} />)

    expect(screen.queryByRole("button", { name: /Insights/ })).toBeNull()
    expect(screen.queryByText(/Seen by club/)).toBeNull()
  })
})
