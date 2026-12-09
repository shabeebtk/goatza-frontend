/**
 * The progress charts' arithmetic and words, with no React in them: the
 * ranges and their locks, rounded ticks, where a point sits on a time axis,
 * values in the player's units, the change in words and the sentence a screen
 * reader hears instead of the picture.
 *
 * Values arrive the way the server keeps them (kg, metres, seconds, counts).
 * The y axis works in DISPLAY units (lb, yards, km…), so its ticks round in
 * the unit on screen; every value written out goes through the same
 * formatters as the bests (`formatPbValue`), so a chart never disagrees with
 * the "Your bests" list above it.
 */

import type {
    ExerciseProgress,
    ProgressDays,
    ProgressMetric,
    ProgressPoint,
    ProgressWeek,
    ProgressWeeks,
    Units,
} from "../types"
import { countOf, formatClock, formatDay, formatPbValue, plural } from "./format"
import { addDays, daysBetween } from "./localDate"
import {
    formatDistance,
    formatNumber,
    formatWeight,
    METRES_PER_MILE,
    METRES_PER_YARD,
    weightToDisplay,
} from "./units"

// ── Ranges and their locks ────────────────────────────────────

export const DAY_RANGES: { days: ProgressDays; label: string; long: string }[] = [
    { days: 30, label: "1M", long: "1 month" },
    { days: 90, label: "3M", long: "3 months" },
    { days: 180, label: "6M", long: "6 months" },
    { days: 365, label: "1Y", long: "1 year" },
    { days: 0, label: "All", long: "All time" },
]

export const WEEK_RANGES: { weeks: ProgressWeeks; label: string; long: string }[] = [
    { weeks: 4, label: "4W", long: "4 weeks" },
    { weeks: 12, label: "12W", long: "12 weeks" },
    { weeks: 26, label: "26W", long: "26 weeks" },
    { weeks: 52, label: "52W", long: "52 weeks" },
]

/** Past the free history (`catalog.limits.history_days`; null = no limit). "All" is past any limit. */
export const isDaysLocked = (days: ProgressDays, historyDays: number | null | undefined): boolean =>
    historyDays !== null && historyDays !== undefined && (days === 0 || days > historyDays)

/** The server's rule: a limit of N days shows ceil(N / 7) weeks. */
export const isWeeksLocked = (weeks: ProgressWeeks, historyDays: number | null | undefined): boolean =>
    historyDays !== null && historyDays !== undefined && weeks > Math.ceil(Math.max(historyDays, 1) / 7)

/** "over 90 days", "over 6 months", "since 3 Mar": the period a sentence talks about. */
export const periodWords = (daysShown: number, firstDate: string | null, today: string): string => {
    if (!daysShown) return firstDate ? `since ${formatDay(firstDate, today)}` : "so far"
    if (daysShown === 180) return "over 6 months"
    if (daysShown === 365) return "over a year"
    return `over ${daysShown} days`
}

// ── Ticks ─────────────────────────────────────────────────────

const tidy = (value: number) => Math.round(value * 1e6) / 1e6

/** A 1 · 2 · 2.5 · 5 · 10 step that cuts `span` into about `target` pieces. */
export const niceStep = (span: number, target: number): number => {
    const raw = span / Math.max(1, target)
    if (!(raw > 0) || !Number.isFinite(raw)) return 1
    const magnitude = 10 ** Math.floor(Math.log10(raw))
    const norm = raw / magnitude
    const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10
    return step * magnitude
}

/**
 * Rounded ticks that cover [lo, hi], lowest first: 3 to 5 of them (so 3–4
 * gridlines between the ends). A flat line gets room around it. `integer`
 * keeps the step whole (counts); `floor` (usually 0) is never crossed.
 */
export const niceTicks = (
    lo: number,
    hi: number,
    options: { integer?: boolean; floor?: number | null; target?: number } = {}
): number[] => {
    const floor = options.floor === undefined ? 0 : options.floor
    let low = Math.min(lo, hi)
    let high = Math.max(lo, hi)
    if (!(high > low)) {
        const pad = Math.abs(high) > 0 ? Math.abs(high) * 0.1 : 1
        low -= pad
        high += pad
    }
    if (floor !== null) low = Math.max(floor, low)
    let step = niceStep(high - low, options.target ?? 3)
    if (options.integer) step = Math.max(1, Math.round(step))
    let start = Math.floor(low / step) * step
    if (floor !== null) start = Math.max(floor, start)
    const end = Math.ceil(high / step) * step
    const ticks: number[] = []
    for (let value = start; value <= end + step / 2; value += step) ticks.push(tidy(value))
    if (ticks.length < 2) ticks.push(tidy(start + step))
    return ticks
}

/** 0 at the bottom tick, 100 at the top: a value's height in percent. */
export const yPercent = (value: number, ticks: number[]): number => {
    const lo = ticks[0]
    const hi = ticks[ticks.length - 1]
    if (!(hi > lo)) return 50
    return ((value - lo) / (hi - lo)) * 100
}

// ── Time on the x axis ────────────────────────────────────────

/** How far in from each end the "Best …" label's neighbours are looked for, in percent. */
const PB_ZONE = 35
/** The height the label needs beside its line, in percent of the plot. */
const PB_ROOM = 18

/**
 * Where the "Best …" label sits on its dashed line, so it never covers the data.
 * An improving player's latest point IS the best, at the right end, so the
 * label goes to whichever end has its nearest point farther from the line
 * (the right on a tie), and on the side of the line away from that point,
 * unless the line is too close to the top or bottom for it. Points are in plot
 * percent: x from the left, y from the bottom.
 */
export const pbLabelPlacement = (
    pbY: number,
    points: { x: number; y: number }[]
): { end: "left" | "right"; below: boolean } => {
    const nearest = (inZone: (x: number) => boolean) =>
        points.filter((point) => inZone(point.x)).reduce<{ x: number; y: number } | null>(
            (best, point) => (best === null || Math.abs(point.y - pbY) < Math.abs(best.y - pbY) ? point : best),
            null
        )
    const gap = (point: { y: number } | null) => (point ? Math.abs(point.y - pbY) : Infinity)
    const left = nearest((x) => x <= PB_ZONE)
    const right = nearest((x) => x >= 100 - PB_ZONE)
    const end = gap(left) > gap(right) ? "left" : "right"
    const near = end === "left" ? left : right
    // No room above the line near the top, none below it near the bottom.
    if (pbY > 100 - PB_ROOM) return { end, below: true }
    if (pbY < PB_ROOM) return { end, below: false }
    return { end, below: near !== null && near.y > pbY }
}
export type TimeDomain = { start: string; end: string; span: number }

/**
 * The window the line is drawn in: the range's first day to today, or the
 * first session to today for "everything". Real time, so a gap in training
 * is a gap on the chart.
 */
export const timeDomain = (daysShown: number, firstDate: string | null, today: string): TimeDomain => {
    const start = daysShown ? addDays(today, -(daysShown - 1)) : (firstDate ?? today)
    const from = start > today ? today : start
    return { start: from, end: today, span: Math.max(0, daysBetween(from, today)) }
}

/** 0 at the window's first day, 100 at today. */
export const xPercent = (date: string, domain: TimeDomain): number => {
    if (domain.span <= 0) return 50
    const offset = daysBetween(domain.start, date)
    return Math.min(100, Math.max(0, (offset / domain.span) * 100))
}

/** Three dates under the axis: the start, the middle, the end. */
export const timeTicks = (domain: TimeDomain): string[] => {
    if (domain.span <= 0) return [domain.end]
    if (domain.span < 2) return [domain.start, domain.end]
    return [domain.start, addDays(domain.start, Math.round(domain.span / 2)), domain.end]
}

// ── Values in the player's units ──────────────────────────────

const COUNT_FIELDS = new Set(["reps", "count", "made", "rounds", "attempts"])
const BALL_MASTERY = "ball_mastery"

/**
 * What a count is a count of, as the session headline words it: a ball
 * mastery drill counts touches; reps and rounds say so; anything else is a
 * bare number.
 */
export const countNoun = (field: string, categoryKey?: string | null): [string, string] | null => {
    if (field === "reps") return ["rep", "reps"]
    if (field === "rounds") return ["round", "rounds"]
    if (field === "count" && categoryKey === BALL_MASTERY) return ["touch", "touches"]
    return null
}

/** One value, exactly as the bests write it, with the count's noun: "48 touches", "62.5 kg", "12.43 s". */
export const formatProgressValue = (
    metric: Pick<ProgressMetric, "field" | "key">,
    value: number,
    units: Units,
    categoryKey?: string | null
): string => {
    const noun = countNoun(metric.field, categoryKey)
    if (noun) return countOf(value, noun[0], noun[1])
    return formatPbValue({ field: metric.field, value, metric: metric.key }, units)
}

type AxisScale = {
    /** A stored value → the number the axis plots. */
    toAxis: (value: number) => number
    /** A tick (axis units) → its label. */
    label: (tick: number) => string
    integer: boolean
}

/**
 * How the y axis counts for a field: kg or lb; m / km or yd / mi (picked by
 * the biggest value, so ticks round in the unit shown); seconds as "45 s" or
 * "1:30"; counts as whole numbers.
 */
export const axisScale = (field: string, units: Units, maxValue: number): AxisScale => {
    if (field === "weight_kg" || field === "volume_kg") {
        const unit = units.units_weight
        return {
            toAxis: (kg) => weightToDisplay(kg, unit),
            label: (tick) => `${formatNumber(tick)} ${unit}`,
            integer: false,
        }
    }
    if (field === "distance_m") {
        if (units.units_distance === "imperial") {
            if (maxValue >= METRES_PER_MILE) {
                return {
                    toAxis: (m) => m / METRES_PER_MILE,
                    label: (tick) => `${formatNumber(tick)} mi`,
                    integer: false,
                }
            }
            return {
                toAxis: (m) => m / METRES_PER_YARD,
                label: (tick) => `${formatNumber(tick, 0)} yd`,
                integer: true,
            }
        }
        if (maxValue >= 1000) {
            return { toAxis: (m) => m / 1000, label: (tick) => `${formatNumber(tick)} km`, integer: false }
        }
        return { toAxis: (m) => m, label: (tick) => `${formatNumber(tick, 0)} m`, integer: true }
    }
    if (field === "seconds") {
        const clock = maxValue >= 60
        return {
            toAxis: (s) => s,
            label: (tick) => (clock ? formatClock(tick) : `${formatNumber(tick)} s`),
            integer: false,
        }
    }
    return {
        toAxis: (v) => v,
        label: (tick) => formatNumber(tick),
        integer: COUNT_FIELDS.has(field),
    }
}

// ── Buckets ───────────────────────────────────────────────────

/** A bucket's chip: "30 s", "20 m", "of 10"; the server's label for anything else. */
export const bucketChipLabel = (
    metricKey: string,
    bucket: { bucket: number; label: string },
    units: Units
): string => {
    const b = bucket.bucket
    switch (metricKey) {
        case "most_in_time":
        case "most_rounds":
            return b > 0 ? `${formatNumber(b)} s` : "No limit"
        case "fastest_over":
            return formatDistance(b, units.units_distance)
        case "most_made":
            return `of ${formatNumber(b)}`
        default:
            return bucket.label || formatNumber(b)
    }
}

/** What a value is "in": " in 30 s", " for 20 m", " of 10"; "" with no bucket. */
export const bucketPhrase = (metricKey: string, bucket: number | null, units: Units): string => {
    if (!bucket) return ""
    switch (metricKey) {
        case "most_in_time":
        case "most_rounds":
            return ` in ${formatNumber(bucket)} s`
        case "fastest_over":
            return ` for ${formatDistance(bucket, units.units_distance)}`
        case "most_made":
            return ` of ${formatNumber(bucket)}`
        default:
            return ""
    }
}

// ── Best, first, latest, and the change in words ──────────────

/** Is `a` better than `b` for this metric? */
export const isBetter = (best: ProgressMetric["best"], a: number, b: number): boolean =>
    best === "min" ? a < b : a > b

export const bestPoint = (points: ProgressPoint[], best: ProgressMetric["best"]): ProgressPoint | null =>
    points.reduce<ProgressPoint | null>((top, point) => (top === null || isBetter(best, point.value, top.value) ? point : top), null)

const MINUS = "−"

const timeAmount = (seconds: number): string =>
    seconds < 60 ? `${formatNumber(seconds)} s` : formatClock(seconds, { hundredths: seconds % 1 !== 0 })

/**
 * The change from the first value to the latest, in words: "+17 touches",
 * "0.42 s faster", "+2.5 kg", "−20 m", "No change". A time that should go
 * down says faster / slower; one that should go up says longer / shorter.
 */
export const formatChange = (
    metric: Pick<ProgressMetric, "field" | "best" | "key">,
    first: number,
    latest: number,
    units: Units,
    categoryKey?: string | null
): string => {
    const diff = tidy(latest - first)
    if (diff === 0) return "No change"
    const size = Math.abs(diff)
    const sign = diff > 0 ? "+" : MINUS
    switch (metric.field) {
        case "seconds":
            if (metric.best === "min") return `${timeAmount(size)} ${diff < 0 ? "faster" : "slower"}`
            return `${timeAmount(size)} ${diff > 0 ? "longer" : "shorter"}`
        case "weight_kg":
        case "volume_kg":
            return `${sign}${formatWeight(size, units.units_weight)}`
        case "distance_m":
            return `${sign}${formatDistance(size, units.units_distance)}`
        default: {
            const noun = countNoun(metric.field, categoryKey)
            return noun ? `${sign}${formatNumber(size)} ${plural(size, noun[0], noun[1])}` : `${sign}${formatNumber(size)}`
        }
    }
}

/** Did the latest value beat the first one? null when they are equal. */
export const improved = (best: ProgressMetric["best"], first: number, latest: number): boolean | null =>
    first === latest ? null : isBetter(best, latest, first)

export const sideName = (side: string): string => (side === "left" ? "Left" : side === "right" ? "Right" : "")

// ── The sentence ──────────────────────────────────────────────

/**
 * What the chart says, for `role="img"`: "Best 48 touches in 30 s, up from 31
 * over 90 days." A time to beat goes "down from". Per side, one clause each.
 * Null when there is nothing to describe (the empty state says it instead).
 */
export const progressSentence = (
    progress: Pick<ExerciseProgress, "metric" | "series" | "bucket" | "range">,
    units: Units,
    today: string,
    categoryKey?: string | null
): string | null => {
    const { metric } = progress
    const phrase = bucketPhrase(metric.key, progress.bucket, units)
    const value = (v: number) => formatProgressValue(metric, v, units, categoryKey)
    const lines = progress.series.filter((row) => row.points.length > 0)
    if (lines.length === 0) return null
    const firstDate = lines.map((row) => row.points[0].date).sort()[0] ?? null
    const period = periodWords(progress.range.days_shown, firstDate, today)
    const clauses = lines.map((row) => {
        const top = bestPoint(row.points, metric.best) as ProgressPoint
        const first = row.points[0]
        const lead = row.side ? `${sideName(row.side)} best` : "Best"
        if (row.points.length < 2 || !isBetter(metric.best, top.value, first.value)) {
            return `${lead} ${value(top.value)}${phrase}`
        }
        const direction = metric.best === "min" ? "down" : "up"
        return `${lead} ${value(top.value)}${phrase}, ${direction} from ${value(first.value)}`
    })
    return `${clauses.join("; ")} ${period}.`
}

// ── Weeks ─────────────────────────────────────────────────────

/** "3 h 05 min", "45 min". */
export const formatMinutesTotal = (minutes: number): string => {
    const total = Math.max(0, Math.round(minutes))
    const hours = Math.floor(total / 60)
    if (hours === 0) return `${total} min`
    return `${hours} h ${String(total % 60).padStart(2, "0")} min`
}

/** "12 sessions · 6 h 05 min · 4 active weeks". */
export const weeklyTotalsLine = (totals: { sessions: number; minutes: number; active_weeks: number }): string =>
    [
        countOf(totals.sessions, "session"),
        formatMinutesTotal(totals.minutes),
        `${formatNumber(totals.active_weeks)} active ${plural(totals.active_weeks, "week")}`,
    ].join(" · ")

/** "Week of 3 Mar: 2 sessions · 45 min · 1 match". */
export const weekTooltip = (week: ProgressWeek, today: string): string => {
    const parts = weekTooltipParts(week, today)
    return `${parts.week}: ${parts.facts.join(" · ")}`
}

/** The tooltip's pieces, so it can break between the facts and never inside one. */
export const weekTooltipParts = (week: ProgressWeek, today: string): { week: string; facts: string[] } => ({
    week: `Week of ${formatDay(week.start, today)}`,
    facts: [countOf(week.sessions, "session"), `${formatNumber(week.minutes)} min`, countOf(week.matches, "match", "matches")],
})

/** For `role="img"`: "Sessions per week over 12 weeks: 9 in all, most 3 in the week of 3 Mar." */
export const weeklySentence = (
    title: string,
    weeks: ProgressWeek[],
    value: (week: ProgressWeek) => number,
    unit: [string, string],
    today: string
): string => {
    const total = weeks.reduce((sum, week) => sum + value(week), 0)
    const top = weeks.reduce<ProgressWeek | null>((best, week) => (best === null || value(week) > value(best) ? week : best), null)
    const span = `${weeks.length} ${plural(weeks.length, "week")}`
    if (!top || value(top) === 0) return `${title} over ${span}: none yet.`
    return `${title} over ${span}: ${countOf(total, unit[0], unit[1])} in all, most ${formatNumber(value(top))} in the week of ${formatDay(top.start, today)}.`
}
