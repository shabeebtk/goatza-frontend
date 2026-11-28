// @vitest-environment jsdom
/**
 * The insights sheet: every row, the rows that hide when their value is null,
 * a failed load, and a locked answer handing over to the upgrade sheet.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ApplicationInsights, ApplicationMatch } from "../../services/applicationInsights.api"
import { formatSeenDateTime } from "../../insightsFormat"
import ApplicationInsightsSheet from "./ApplicationInsightsSheet"

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/recruitments",
}))
vi.mock("@iconify/react", () => ({
  Icon: ({ icon, "aria-label": label }: { icon: string; "aria-label"?: string }) => (
    <span data-icon={icon} aria-label={label} />
  ),
}))

const SEEN = "2026-11-12T10:30:00Z"

const match = (overrides: Partial<ApplicationMatch> = {}): ApplicationMatch => ({
  sport_match: "primary",
  position_match: true,
  your_positions: ["Striker"],
  wanted_positions: ["Striker", "Winger"],
  distance_km: 8,
  is_remote: false,
  age_eligible: true,
  age_category: "U17",
  based_on: "profile_today",
  ...overrides,
})

const unlocked = (overrides: Partial<Extract<ApplicationInsights, { locked: false }>> = {}) => ({
  locked: false as const,
  applicants_count: 12,
  seen_by_club_at: SEEN,
  applied_rank: 3,
  match: match(),
  ...overrides,
})

const renderSheet = (props: Partial<{ onClose: () => void; onLocked: () => void }> = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApplicationInsightsSheet
        applicationId="app-1"
        onClose={props.onClose ?? vi.fn()}
        onLocked={props.onLocked ?? vi.fn()}
      />
    </QueryClientProvider>
  )

const row = (label: string) => screen.getByText(label).closest("div") as HTMLElement

beforeEach(() => {
  mocks.get.mockReset()
})

afterEach(cleanup)

describe("ApplicationInsightsSheet", () => {
  it("shows every row, asked as the person", async () => {
    mocks.get.mockResolvedValue({ data: { data: unlocked() } })
    renderSheet()

    expect(screen.getByRole("dialog", { name: "Application insights" })).toBeTruthy()
    expect(await screen.findByText(formatSeenDateTime(SEEN))).toBeTruthy()
    expect(screen.getByText("You were applicant #3 of 12")).toBeTruthy()
    expect(screen.getByText("Your match")).toBeTruthy()
    expect(screen.getByText("Based on your profile today")).toBeTruthy()
    expect(row("Sport").querySelector('[aria-label="Yes"]')).toBeTruthy()
    expect(row("Position").textContent).toContain("Striker")
    expect(row("Distance").textContent).toContain("8 km away")
    expect(row("Age group").textContent).toContain("U17")
    expect(
      screen.getByText(
        "Clubs never see whether you use Pro, and Pro never changes your place in their list."
      )
    ).toBeTruthy()
    expect(mocks.get).toHaveBeenCalledWith("/recruitments/applications/app-1/insights", {
      actor: { type: "user" },
    })
  })

  it("says not yet, a wanted position, remote, and a missed sport", async () => {
    mocks.get.mockResolvedValue({
      data: {
        data: unlocked({
          seen_by_club_at: null,
          match: match({
            sport_match: "none",
            position_match: false,
            your_positions: [],
            is_remote: true,
            distance_km: null,
          }),
        }),
      },
    })
    renderSheet()

    expect(await screen.findByText("Not yet")).toBeTruthy()
    expect(row("Sport").querySelector('[aria-label="No"]')).toBeTruthy()
    expect(screen.getByText("They're looking for Striker, Winger")).toBeTruthy()
    expect(row("Distance").textContent).toContain("Remote")
  })

  it("hides the position, distance and age rows when they are null", async () => {
    mocks.get.mockResolvedValue({
      data: {
        data: unlocked({
          match: match({ position_match: null, distance_km: null, age_category: null }),
        }),
      },
    })
    renderSheet()

    await screen.findByText("You were applicant #3 of 12")
    expect(screen.queryByText("Position")).toBeNull()
    expect(screen.queryByText("Distance")).toBeNull()
    expect(screen.queryByText("Age group")).toBeNull()
    expect(screen.getByText("Sport")).toBeTruthy()
  })

  it("a failed load offers a retry", async () => {
    mocks.get.mockRejectedValue(new Error("500"))
    renderSheet()

    expect(await screen.findByText("Couldn't load these insights.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })

  it("a locked answer closes the sheet and hands over to the upgrade sheet", async () => {
    mocks.get.mockResolvedValue({
      data: {
        data: { locked: true, applicants_count: 12, seen_by_club_at: null, applied_rank: null, match: null },
      },
    })
    const onClose = vi.fn()
    const onLocked = vi.fn()
    renderSheet({ onClose, onLocked })

    await waitFor(() => expect(onLocked).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(screen.queryByText(/You were applicant/)).toBeNull()
  })
})
