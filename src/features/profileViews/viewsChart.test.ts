/**
 * The views chart's rules with no React in them: when there is a chart at all,
 * when it is drawn per week, and the 7-day buckets counted back from the last day.
 */

import { describe, expect, it } from "vitest"

import {
  hasEnoughViewDays,
  isWeekly,
  viewDays,
  weeklyBuckets,
  type ViewPoint,
} from "./viewsChart"

const DAY_MS = 24 * 60 * 60 * 1000

/** `length` daily points ending on `last`, oldest first, counts from `count(i)`. */
function series(length: number, last: string, count: (index: number) => number = () => 1): ViewPoint[] {
  const end = Date.parse(`${last}T00:00:00Z`)
  return Array.from({ length }, (_, index) => ({
    date: new Date(end - (length - 1 - index) * DAY_MS).toISOString().slice(0, 10),
    count: count(index),
  }))
}

const sum = (counts: number[]) => counts.reduce((total, count) => total + count, 0)

describe("weeklyBuckets", () => {
  it("90 daily points → 13 buckets, the last ending on the last day, the totals matching", () => {
    const points = series(90, "2026-12-21", (index) => (index * 7) % 5)
    const buckets = weeklyBuckets(points)

    expect(buckets).toHaveLength(13)
    expect(buckets[buckets.length - 1].end).toBe("2026-12-21")
    expect(buckets[buckets.length - 1].start).toBe("2026-12-15")
    expect(sum(buckets.map((bucket) => bucket.count))).toBe(sum(points.map((point) => point.count)))
  })

  it("counts back from the last day: every bucket is 7 days except a partial first one", () => {
    const points = series(90, "2026-12-21")
    const buckets = weeklyBuckets(points)

    // 90 = 6 + 12 × 7: the first bucket starts on the first day and holds six.
    expect(buckets[0]).toEqual({ start: points[0].date, end: "2026-09-28", count: 6 })
    buckets.slice(1).forEach((bucket) => expect(bucket.count).toBe(7))
    // Oldest first, back to back with no gap.
    for (let index = 1; index < buckets.length; index += 1) {
      const gap = Date.parse(buckets[index].start) - Date.parse(buckets[index - 1].end)
      expect(gap).toBe(DAY_MS)
    }
  })

  it("puts each view in the week of its date, not its position", () => {
    // Three days missing in the middle of the week before last.
    const points = series(21, "2026-12-21").filter(
      (point) => !["2026-12-09", "2026-12-10", "2026-12-11"].includes(point.date)
    )
    const buckets = weeklyBuckets(points)

    expect(buckets.map((bucket) => [bucket.start, bucket.end, bucket.count])).toEqual([
      ["2026-12-01", "2026-12-07", 7],
      ["2026-12-08", "2026-12-14", 4],
      ["2026-12-15", "2026-12-21", 7],
    ])
  })

  it("is empty for no points", () => {
    expect(weeklyBuckets([])).toEqual([])
  })
})

describe("when there is a chart, and which kind", () => {
  it("views on 2 different days → no chart; on 3 → a chart", () => {
    const two = series(90, "2026-12-21", (index) => (index === 10 || index === 80 ? 2 : 0))
    const three = series(90, "2026-12-21", (index) => (index === 10 || index === 50 || index === 80 ? 1 : 0))

    expect(viewDays(two)).toBe(2)
    expect(hasEnoughViewDays(two)).toBe(false)
    expect(viewDays(three)).toBe(3)
    expect(hasEnoughViewDays(three)).toBe(true)
  })

  it("many views on one day are still one day", () => {
    expect(hasEnoughViewDays(series(7, "2026-12-21", (index) => (index === 3 ? 40 : 0)))).toBe(false)
  })

  it("7 and 30 days are daily; 90 is weekly", () => {
    expect(isWeekly(series(7, "2026-12-21"))).toBe(false)
    expect(isWeekly(series(30, "2026-12-21"))).toBe(false)
    expect(isWeekly(series(31, "2026-12-21"))).toBe(false)
    expect(isWeekly(series(90, "2026-12-21"))).toBe(true)
  })
})
