/**
 * The rules behind the profile views chart, with no React in them.
 *
 * - FEWER THAN 3 DIFFERENT DAYS with views → no chart at all. Two bars in a
 *   row of 90 empty slots read as "nothing here"; the summary above it (the
 *   total, people and clubs, the tiles) and the "Who viewed" list already say
 *   everything those views are.
 * - A period longer than 31 days (the 90-day view) → one bar per WEEK. Ninety
 *   1px slivers can't be read on a 360px phone.
 * - 7 and 30 days → one bar per day, as before.
 */

export interface ViewPoint {
  /** "YYYY-MM-DD", one point per day, oldest first (the server's `trend`). */
  date: string
  count: number
}

export interface WeekBucket {
  /** The earliest day in the bucket; the first bucket may be partial. */
  start: string
  /** The latest day in the bucket; the last bucket ends on the last day. */
  end: string
  count: number
}

/** The chart is drawn from this many different days with views. */
export const MIN_VIEW_DAYS = 3

/** A period longer than this is drawn per week. */
export const DAILY_MAX_DAYS = 31

const DAY_MS = 24 * 60 * 60 * 1000

/** "YYYY-MM-DD" → a UTC day number, so no time zone or DST can move it. */
function dayNumber(date: string): number {
  const [year, month, day] = date.split("-").map(Number)
  return Math.round(Date.UTC(year, (month || 1) - 1, day || 1) / DAY_MS)
}

/** How many different days have at least one view. */
export function viewDays(points: ViewPoint[]): number {
  return new Set(points.filter((point) => point.count > 0).map((point) => point.date)).size
}

/** Whether the chart is worth drawing at all (see the module comment). */
export function hasEnoughViewDays(points: ViewPoint[]): boolean {
  return viewDays(points) >= MIN_VIEW_DAYS
}

/** Whether `points` are drawn per week rather than per day. */
export function isWeekly(points: ViewPoint[]): boolean {
  return points.length > DAILY_MAX_DAYS
}

/** A UTC day number → "YYYY-MM-DD". */
function dateOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

/**
 * The daily points in 7-day buckets counted BACK from the last day: the last
 * bucket is always "this week" (the last day and the six before it) and the
 * first may be partial (it starts on the first day). Oldest bucket first, like
 * the points. Each bucket's days come from the dates, not from positions, so
 * a missing day can't shift a week or drop one.
 */
export function weeklyBuckets(points: ViewPoint[]): WeekBucket[] {
  if (points.length === 0) return []
  const days = points.map((point) => dayNumber(point.date))
  const first = Math.min(...days)
  const last = Math.max(...days)
  const weeks = Math.floor((last - first) / 7) + 1

  const counts = new Array<number>(weeks).fill(0)
  points.forEach((point, index) => {
    counts[Math.floor((last - days[index]) / 7)] += point.count
  })

  const buckets: WeekBucket[] = []
  for (let weeksBack = weeks - 1; weeksBack >= 0; weeksBack -= 1) {
    const end = last - weeksBack * 7
    buckets.push({
      start: dateOf(Math.max(first, end - 6)),
      end: dateOf(end),
      count: counts[weeksBack],
    })
  }
  return buckets
}
