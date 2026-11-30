"use client"

/**
 * "Views per day" on /profile-views: one thin bar per day.
 *
 * Daily profile views are mostly 0 or 1, and the dashboard's TrendChart drew
 * them as a line, which read as a row of spikes. A bar per day says what the
 * numbers are: a day with views has a bar, a day without has none. Bars stand
 * on the baseline, with rounded tops and a 2px gap, in the brand colour; the
 * tallest day sets the scale.
 *
 * The head (title, "{n} this period") and the axis (first, middle and last
 * day) are the same as TrendChart's, so the card reads the same as before.
 * The dashboard's TrendChart is untouched.
 */

import { useMemo } from "react"
import { Icon } from "@iconify/react"
import dayjs from "dayjs"
import styles from "./DailyViewsChart.module.css"

export interface DailyPoint {
  date: string
  count: number
}

interface DailyViewsChartProps {
  points: DailyPoint[]
  title?: string
}

export default function DailyViewsChart({ points, title = "Views per day" }: DailyViewsChartProps) {
  const { total, peak } = useMemo(() => {
    const counts = points.map((point) => point.count)
    return {
      total: counts.reduce((sum, count) => sum + count, 0),
      peak: Math.max(...counts, 1),
    }
  }, [points])

  const firstDate = points[0]?.date
  const midDate = points[Math.floor(points.length / 2)]?.date
  const lastDate = points[points.length - 1]?.date

  return (
    <div className={styles.chart}>
      <div className={styles.head}>
        <span className={styles.titleWrap}>
          <span className={styles.iconDot}>
            <Icon icon="mdi:eye-outline" width={16} height={16} />
          </span>
          <span className={styles.title}>{title}</span>
        </span>
        <span className={styles.total}>
          {total}
          <span className={styles.totalLabel}>this period</span>
        </span>
      </div>

      <div
        className={styles.plot}
        role="img"
        aria-label={`${title}: ${total} over the period, peak ${peak} per day`}
      >
        {points.map((point) => (
          <span key={point.date} className={styles.slot}>
            {point.count > 0 && (
              <span
                className={styles.bar}
                data-testid="daily-bar"
                data-date={point.date}
                style={{ height: `${(point.count / peak) * 100}%` }}
              />
            )}
          </span>
        ))}
      </div>

      <div className={styles.axis}>
        <span>{firstDate ? dayjs(firstDate).format("MMM D") : ""}</span>
        <span>{midDate ? dayjs(midDate).format("MMM D") : ""}</span>
        <span>{lastDate ? dayjs(lastDate).format("MMM D") : ""}</span>
      </div>
    </div>
  )
}
