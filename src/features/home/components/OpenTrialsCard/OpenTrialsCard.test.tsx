// @vitest-environment jsdom
/**
 * "Open trials for you" on Home: the top three ELIGIBLE, still-open trials
 * from the discover rail's own query. Nothing at all while loading, on an
 * error, or when there is nothing to show — Home is the feed.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const discover = vi.hoisted(() => ({ value: { data: undefined as unknown, isLoading: false } }))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}))
vi.mock("@/features/recruitments/hooks/useRecruitments", () => ({
  useRecruitmentDiscover: () => discover.value,
}))

import OpenTrialsCard, { pickOpenTrials } from "./OpenTrialsCard"

const trial = (id: string, overrides: Record<string, unknown> = {}) =>
  ({
    id,
    title: `Trial ${id}`,
    city: "Kozhikode",
    venue_name: "",
    event_date: "2099-01-20",
    timezone: "Asia/Kolkata",
    status: "active",
    application_deadline: null,
    organization: { id: "o1", name: "Malabar United FC", username: "malabarutd", logo: "" },
    match: { is_eligible: true, sport_match: "primary", position_match: true },
    ...overrides,
  }) as never

beforeEach(() => {
  discover.value = { data: undefined, isLoading: false }
})

afterEach(cleanup)

describe("pickOpenTrials", () => {
  it("keeps the eligible ones, in the rail's order, three at most", () => {
    const picked = pickOpenTrials([
      trial("a"),
      trial("b", { match: { is_eligible: false } }),
      trial("c"),
      trial("d"),
      trial("e"),
    ])

    expect(picked.map((t: { id: string }) => t.id)).toEqual(["a", "c", "d"])
  })

  it("drops a trial whose applications have closed", () => {
    const picked = pickOpenTrials([trial("a", { application_deadline: "2000-01-01T00:00:00Z" }), trial("b")])

    expect(picked.map((t: { id: string }) => t.id)).toEqual(["b"])
  })

  it("an unscored row counts as eligible", () => {
    expect(pickOpenTrials([trial("a", { match: undefined })])).toHaveLength(1)
  })

  it("nothing in, nothing out", () => {
    expect(pickOpenTrials(undefined)).toEqual([])
  })
})

describe("OpenTrialsCard", () => {
  it("renders nothing while loading", () => {
    discover.value = { data: undefined, isLoading: true }
    const { container } = render(<OpenTrialsCard />)

    expect(container.innerHTML).toBe("")
  })

  it("renders nothing when every trial is out of reach", () => {
    discover.value = { data: { recommended: [trial("a", { match: { is_eligible: false } })] }, isLoading: false }
    const { container } = render(<OpenTrialsCard />)

    expect(container.innerHTML).toBe("")
  })

  it("lists the trials with links and a See all", () => {
    discover.value = { data: { recommended: [trial("a"), trial("b")] }, isLoading: false }
    render(<OpenTrialsCard />)

    expect(screen.getByText("Open trials for you")).toBeTruthy()
    expect(screen.getByText("Trial a").closest("a")?.getAttribute("href")).toBe("/recruitments/a")
    expect(screen.getByText("See all").getAttribute("href")).toBe("/recruitments")
    expect(screen.getAllByText(/Malabar United FC/)).toHaveLength(2)
  })

  it("names the day at the ground, not the UTC one the date is stored as", () => {
    // 20:00 UTC on the 8th is 1:30 am on Saturday the 9th in India.
    discover.value = {
      data: { recommended: [trial("a", { event_date: "2027-01-08T20:00:00Z", timezone: "Asia/Kolkata" })] },
      isLoading: false,
    }
    const { container } = render(<OpenTrialsCard />)

    expect(container.textContent).toContain("Sat 9 Jan")
    expect(container.textContent).not.toContain("8 Jan")
  })
})
