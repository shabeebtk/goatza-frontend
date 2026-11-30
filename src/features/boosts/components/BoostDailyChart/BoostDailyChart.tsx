/**
 * A boost's days: a wide bar for impressions, a narrow darker bar inside it
 * for taps, standing on one baseline, the busiest day setting the scale. The
 * legend names both with their shapes, and a visually hidden table carries the
 * numbers, so nothing is told by colour alone.
 */

import { formatCount } from "../../boosts"
import type { BoostDailyRow } from "../../types"
import styles from "./BoostDailyChart.module.css"

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" })

function dayLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? date : DAY.format(parsed)
}

export default function BoostDailyChart({ daily }: { daily: BoostDailyRow[] }) {
  if (daily.length === 0) {
    return <p className={styles.empty}>No impressions yet. They show here day by day.</p>
  }
  const top = Math.max(1, ...daily.map((row) => row.impressions))
  const first = daily[0]
  const last = daily[daily.length - 1]

  return (
    <figure className={styles.figure}>
      <div className={styles.legend}>
        <span className={styles.legendItem}>
          <span className={`${styles.swatch} ${styles.swatchImpressions}`} aria-hidden="true" />
          Impressions
        </span>
        <span className={styles.legendItem}>
          <span className={`${styles.swatch} ${styles.swatchTaps}`} aria-hidden="true" />
          Taps
        </span>
      </div>

      <div className={styles.chart} aria-hidden="true">
        {daily.map((row) => (
          <div key={row.date} className={styles.column} title={`${dayLabel(row.date)}: ${row.impressions} impressions, ${row.taps} taps`}>
            {row.impressions > 0 && (
              <span
                className={styles.impressions}
                style={{ height: `${(row.impressions / top) * 100}%` }}
              >
                {row.taps > 0 && (
                  <span
                    className={styles.taps}
                    style={{ height: `${Math.min(100, (row.taps / row.impressions) * 100)}%` }}
                  />
                )}
              </span>
            )}
          </div>
        ))}
      </div>

      <div className={styles.axis} aria-hidden="true">
        <span>{dayLabel(first.date)}</span>
        {daily.length > 1 && <span>{dayLabel(last.date)}</span>}
      </div>

      <table className={styles.srOnly}>
        <caption>Impressions and taps per day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Impressions</th>
            <th scope="col">Taps</th>
          </tr>
        </thead>
        <tbody>
          {daily.map((row) => (
            <tr key={row.date}>
              <th scope="row">{dayLabel(row.date)}</th>
              <td>{formatCount(row.impressions)}</td>
              <td>{formatCount(row.taps)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
