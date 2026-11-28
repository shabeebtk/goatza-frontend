// @vitest-environment jsdom
/**
 * Profile views → "Views per day": a bar for every day with views, none for a
 * day without, scaled to the busiest day, and the same head and axis as before.
 */

import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import DailyViewsChart from "./DailyViewsChart"

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))

afterEach(cleanup)

const points = [
  { date: "2026-11-21", count: 0 },
  { date: "2026-11-22", count: 1 },
  { date: "2026-11-23", count: 0 },
  { date: "2026-11-24", count: 4 },
  { date: "2026-11-25", count: 0 },
  { date: "2026-11-26", count: 2 },
  { date: "2026-11-27", count: 0 },
]

describe("DailyViewsChart", () => {
  it("draws one bar per day with views and none for a zero day", () => {
    const { container } = render(<DailyViewsChart points={points} />)
    const bars = Array.from(container.querySelectorAll<HTMLElement>("[data-testid='daily-bar']"))

    expect(bars.map((bar) => bar.dataset.date)).toEqual(["2026-11-22", "2026-11-24", "2026-11-26"])
    // A slot for every day, so the days stay evenly spaced.
    expect(container.querySelector("[role='img']")?.children.length).toBe(points.length)
  })

  it("scales to the busiest day", () => {
    const { container } = render(<DailyViewsChart points={points} />)
    const heights = Array.from(container.querySelectorAll<HTMLElement>("[data-testid='daily-bar']")).map(
      (bar) => bar.style.height
    )

    expect(heights).toEqual(["25%", "100%", "50%"])
  })

  it("keeps the total and the axis labels", () => {
    const { container } = render(<DailyViewsChart points={points} />)
    const text = container.textContent ?? ""

    expect(text).toContain("Views per day")
    expect(text).toContain("7this period")
    expect(text).toContain("Nov 21")
    expect(text).toContain("Nov 24")
    expect(text).toContain("Nov 27")
    expect(container.querySelector("[role='img']")?.getAttribute("aria-label")).toBe(
      "Views per day: 7 over the period, peak 4 per day"
    )
  })

  it("an all-zero window draws no bars", () => {
    const { container } = render(
      <DailyViewsChart points={points.map((point) => ({ ...point, count: 0 }))} />
    )

    expect(container.querySelectorAll("[data-testid='daily-bar']").length).toBe(0)
    expect(container.textContent).toContain("0this period")
  })
})
