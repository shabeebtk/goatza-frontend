"use client"

/**
 * The views chart on /profile-views: one thin bar per day, or per WEEK for a
 * period longer than 31 days (the 90-day view: ninety 1px slivers can't be read
 * on a phone). The rules are in `viewsChart.ts`; the page doesn't draw this at
 * all when the views fall on fewer than 3 days (`hasEnoughViewDays`).
 *
 * Daily profile views are mostly 0 or 1, and the dashboard's TrendChart drew
 * them as a line, which read as a row of spikes. A bar per day says what the
 * numbers are: a day with views has a bar, a day without has none. Bars stand
 * on the baseline, with rounded tops and a 2px gap, in the brand colour; the
 * tallest bar sets the scale.
 *
 * The head (title, "{n} this period") and the axis (first, middle and last
 * bar's start date) are the same as TrendChart's, so the card reads the same.
 * The dashboard's TrendChart is untouched.
 */

import { useMemo } from "react"
import { Icon } from "@iconify/react"
import dayjs from "dayjs"
import { isWeekly, weeklyBuckets, type ViewPoint } from "../../viewsChart"
import styles from "./DailyViewsChart.module.css"

export type DailyPoint = ViewPoint

interface DailyViewsChartProps {
  points: DailyPoint[]
  /** Defaults to "Views per day", or "Views per week" when drawn per week. */
  title?: string
}

interface Bar {
  key: string
  /** The first day the bar covers (the axis label). */
  start: string
  count: number
  /** "Mon 15 Dec: 1 view" / "Week of 8 Dec: 3 views". */
  label: string
}

const views = (count: number) => `${count} ${count === 1 ? "view" : "views"}`

function barsFor(points: DailyPoint[], weekly: boolean): Bar[] {
  if (weekly) {
    return weeklyBuckets(points).map((bucket) => ({
      key: bucket.start,
      start: bucket.start,
      count: bucket.count,
      label: `Week of ${dayjs(bucket.start).format("D MMM")}: ${views(bucket.count)}`,
    }))
  }
  return points.map((point) => ({
    key: point.date,
    start: point.date,
    count: point.count,
    label: `${dayjs(point.date).format("ddd D MMM")}: ${views(point.count)}`,
  }))
}

export default function DailyViewsChart({ points, title }: DailyViewsChartProps) {
  const weekly = isWeekly(points)
  const heading = title ?? (weekly ? "Views per week" : "Views per day")

  const { bars, total, peak } = useMemo(() => {
    const bars = barsFor(points, weekly)
    const counts = bars.map((bar) => bar.count)
    return {
      bars,
      total: counts.reduce((sum, count) => sum + count, 0),
      peak: Math.max(...counts, 1),
    }
  }, [points, weekly])

  const firstStart = bars[0]?.start
  const midStart = bars[Math.floor(bars.length / 2)]?.start
  const lastStart = bars[bars.length - 1]?.start

  return (
    <div className={styles.chart}>
      <div className={styles.head}>
        <span className={styles.titleWrap}>
          <span className={styles.iconDot}>
            <Icon icon="mdi:eye-outline" width={16} height={16} />
          </span>
          <span className={styles.title}>{heading}</span>
        </span>
        <span className={styles.total}>
          {total}
          <span className={styles.totalLabel}>this period</span>
        </span>
      </div>

      <div
        className={styles.plot}
        role="img"
        aria-label={`${heading}: ${total} over the period, peak ${peak} per ${weekly ? "week" : "day"}`}
      >
        {bars.map((bar) => (
          <span key={bar.key} className={styles.slot}>
            {bar.count > 0 && (
              <span
                className={styles.bar}
                data-testid="daily-bar"
                data-date={bar.start}
                title={bar.label}
                aria-label={bar.label}
                style={{ height: `${(bar.count / peak) * 100}%` }}
              />
            )}
          </span>
        ))}
      </div>

      <div className={styles.axis}>
        <span>{firstStart ? dayjs(firstStart).format("D MMM") : ""}</span>
        <span>{midStart ? dayjs(midStart).format("D MMM") : ""}</span>
        <span>{lastStart ? dayjs(lastStart).format("D MMM") : ""}</span>
      </div>
    </div>
  )
}
