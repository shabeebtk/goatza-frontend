// @vitest-environment jsdom
/**
 * Profile views → "Views per day": a bar for every day with views, none for a
 * day without, scaled to the busiest day, and the same head and axis as before.
 * A period longer than 31 days → "Views per week", one bar per 7-day bucket.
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
    // Day first, like every other date on the page.
    expect(text).toContain("21 Nov")
    expect(text).toContain("24 Nov")
    expect(text).toContain("27 Nov")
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

  it("names each bar: the day and its views", () => {
    const { container } = render(<DailyViewsChart points={points} />)
    const labels = Array.from(container.querySelectorAll<HTMLElement>("[data-testid='daily-bar']")).map(
      (bar) => [bar.getAttribute("title"), bar.getAttribute("aria-label")]
    )

    expect(labels).toEqual([
      ["Sun 22 Nov: 1 view", "Sun 22 Nov: 1 view"],
      ["Tue 24 Nov: 4 views", "Tue 24 Nov: 4 views"],
      ["Thu 26 Nov: 2 views", "Thu 26 Nov: 2 views"],
    ])
  })

  it("a 30-day period stays 'Views per day', one slot a day", () => {
    const month = series(30, "2026-12-21", (index) => index % 3)
    const { container } = render(<DailyViewsChart points={month} />)

    expect(container.textContent).toContain("Views per day")
    expect(container.textContent).not.toContain("Views per week")
    expect(container.querySelector("[role='img']")?.children.length).toBe(30)
  })

  it("a 90-day period is 'Views per week': 13 weekly bars, week starts on the axis", () => {
    // A view every ninth day, and one on the last day so the last week has a bar.
    const quarter = series(90, "2026-12-21", (index) => (index % 9 === 0 || index === 89 ? 1 : 0))
    const { container } = render(<DailyViewsChart points={quarter} />)
    const plot = container.querySelector("[role='img']")
    const total = quarter.reduce((sum, point) => sum + point.count, 0)

    expect(container.textContent).toContain("Views per week")
    expect(plot?.children.length).toBe(13)
    expect(plot?.getAttribute("aria-label")).toMatch(new RegExp(`^Views per week: ${total} over the period, peak \\d+ per week$`))
    expect(container.textContent).toContain(`${total}this period`)

    // First, middle and last week START: 23 Sep (partial), 3 Nov, 15 Dec.
    const axis = Array.from(plot?.nextElementSibling?.children ?? []).map((span) => span.textContent)
    expect(axis).toEqual(["23 Sep", "3 Nov", "15 Dec"])

    const last = Array.from(container.querySelectorAll<HTMLElement>("[data-testid='daily-bar']")).pop()
    expect(last?.dataset.date).toBe("2026-12-15")
    expect(last?.getAttribute("aria-label")).toMatch(/^Week of 15 Dec: \d+ views?$/)
  })
})

const DAY_MS = 24 * 60 * 60 * 1000

/** `length` daily points ending on `last`, oldest first. */
function series(length: number, last: string, count: (index: number) => number) {
  const end = Date.parse(`${last}T00:00:00Z`)
  return Array.from({ length }, (_, index) => ({
    date: new Date(end - (length - 1 - index) * DAY_MS).toISOString().slice(0, 10),
    count: count(index),
  }))
}
