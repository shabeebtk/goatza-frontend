/**
 * Training words and numbers. Pure: no React, no clock.
 *
 * Every value arrives in kg, metres and seconds; `units` decides only how it
 * is shown (units.ts). Thousands separators and plurals everywhere.
 */

import type { Highlight, PB, SetValues, Units } from "../types"
import { DEFAULT_UNITS } from "../types"
import { formatDistance, formatNumber, formatWeight } from "./units"

export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many)

/** "1 rep", "1,200 reps". */
export const countOf = (n: number, one: string, many?: string) =>
    `${formatNumber(n, 2)} ${plural(n, one, many)}`

const pad2 = (n: number) => String(n).padStart(2, "0")

/** "45 s", "42 min", "1 h 05 min". */
export const formatDuration = (seconds: number): string => {
    const total = Math.max(0, Math.round(seconds))
    if (total < 60) return `${total} s`
    const minutes = Math.round(total / 60)
    if (minutes < 60) return `${minutes} min`
    const hours = Math.floor(minutes / 60)
    return `${hours} h ${pad2(minutes % 60)} min`
}

/**
 * A clock: "0:30", "12:04", "1:02:10". With `hundredths` (a stopwatch):
 * "12.43" under a minute, "1:02.43" from one.
 */
export const formatClock = (seconds: number, options: { hundredths?: boolean } = {}): string => {
    const safe = Math.max(0, seconds)
    if (options.hundredths) {
        const centis = Math.floor(safe * 100 + 1e-6)
        const whole = Math.floor(centis / 100)
        const cs = pad2(centis % 100)
        if (whole < 60) return `${whole}.${cs}`
        const h = Math.floor(whole / 3600)
        const m = Math.floor((whole % 3600) / 60)
        const s = whole % 60
        return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}.${cs}` : `${m}:${pad2(s)}.${cs}`
    }
    const whole = Math.round(safe)
    const h = Math.floor(whole / 3600)
    const m = Math.floor((whole % 3600) / 60)
    const s = whole % 60
    return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`
}

/** Seconds as a short value: "30 s", "3.12 s". */
export const formatSeconds = (seconds: number): string => `${formatNumber(seconds, 2)} s`

/** A time PB or value: "12.43 s" under a minute, "1:02.43" from one. */
const formatTimeValue = (seconds: number, precise: boolean): string =>
    seconds < 60 ? formatSeconds(seconds) : formatClock(seconds, { hundredths: precise && seconds % 1 !== 0 })

type Values = Partial<Record<keyof SetValues, number | null>>

const has = (value: number | null | undefined): value is number =>
    typeof value === "number" && Number.isFinite(value)

/**
 * One logged set in words, per measure: "12 reps", "62.5 kg × 8", "0:30",
 * "48 in 30 s", "12.43 s", "20 m in 3.12 s", "7/10", "5 rounds" /
 * "5 rounds in 3:00". An unknown measure lists what it has.
 */
export const formatSetValues = (measure: string, values: Values, units: Units = DEFAULT_UNITS): string => {
    const { reps, weight_kg, seconds, count, distance_m, made, attempts, rounds } = values
    switch (measure) {
        case "reps":
            return has(reps) ? countOf(reps, "rep") : "—"
        case "weight_reps":
            if (has(weight_kg) && has(reps)) return `${formatWeight(weight_kg, units.units_weight)} × ${formatNumber(reps)}`
            if (has(reps)) return countOf(reps, "rep")
            return "—"
        case "time":
            return has(seconds) ? formatClock(seconds) : "—"
        case "count":
            return has(count) ? formatNumber(count) : "—"
        case "count_in_time":
            if (has(count) && has(seconds)) return `${formatNumber(count)} in ${formatSeconds(seconds)}`
            return has(count) ? formatNumber(count) : "—"
        case "time_to_complete":
            return has(seconds) ? formatTimeValue(seconds, true) : "—"
        case "distance":
            return has(distance_m) ? formatDistance(distance_m, units.units_distance) : "—"
        case "distance_time":
            if (has(distance_m) && has(seconds)) {
                return `${formatDistance(distance_m, units.units_distance)} in ${formatTimeValue(seconds, true)}`
            }
            return has(distance_m) ? formatDistance(distance_m, units.units_distance) : "—"
        case "made_attempts":
            return has(made) && has(attempts) ? `${formatNumber(made)}/${formatNumber(attempts)}` : "—"
        case "rounds":
            if (!has(rounds)) return "—"
            return has(seconds) ? `${countOf(rounds, "round")} in ${formatClock(seconds)}` : countOf(rounds, "round")
        default: {
            const parts: string[] = []
            if (has(weight_kg)) parts.push(formatWeight(weight_kg, units.units_weight))
            if (has(reps)) parts.push(countOf(reps, "rep"))
            if (has(count)) parts.push(formatNumber(count))
            if (has(made) && has(attempts)) parts.push(`${made}/${attempts}`)
            if (has(distance_m)) parts.push(formatDistance(distance_m, units.units_distance))
            if (has(rounds)) parts.push(countOf(rounds, "round"))
            if (has(seconds)) parts.push(formatSeconds(seconds))
            return parts.length ? parts.join(" · ") : "—"
        }
    }
}

export type TargetValues = Values & { sets?: number | null }

/**
 * A planned target: "3 × 30 s", "3 × 10 reps", "3 × 8 · 40 kg",
 * "2 × 10 attempts", "6 × 20 m". Only sets → "3 sets".
 */
export const formatTarget = (measure: string, target: TargetValues, units: Units = DEFAULT_UNITS): string => {
    const sets = has(target.sets) ? target.sets : 1
    const { reps, weight_kg, seconds, count, distance_m, attempts } = target
    const prefix = `${sets} × `
    switch (measure) {
        case "reps":
            if (has(reps)) return `${prefix}${countOf(reps, "rep")}`
            break
        case "weight_reps":
            if (has(reps) && has(weight_kg)) return `${prefix}${formatNumber(reps)} · ${formatWeight(weight_kg, units.units_weight)}`
            if (has(reps)) return `${prefix}${countOf(reps, "rep")}`
            break
        case "time":
        case "count_in_time":
            if (has(seconds)) return `${prefix}${seconds >= 60 ? formatClock(seconds) : formatSeconds(seconds)}`
            break
        case "rounds":
            if (has(seconds)) return `${prefix}${formatClock(seconds)}`
            break
        case "count":
            if (has(count)) return `${prefix}${formatNumber(count)}`
            break
        case "distance":
        case "distance_time":
            if (has(distance_m)) return `${prefix}${formatDistance(distance_m, units.units_distance)}`
            break
        case "made_attempts":
            if (has(attempts)) return `${prefix}${countOf(attempts, "attempt")}`
            break
        default:
            break
    }
    return countOf(sets, "set")
}

/** A best's value alone: "62.5 kg", "12 reps", "12.43 s", "2.4 km", "7". */
export const formatPbValue = (pb: Pick<PB, "field" | "value" | "metric">, units: Units = DEFAULT_UNITS): string => {
    switch (pb.field) {
        case "weight_kg":
        case "volume_kg":
            return formatWeight(pb.value, units.units_weight)
        case "seconds":
            return formatTimeValue(pb.value, true)
        case "distance_m":
            return formatDistance(pb.value, units.units_distance)
        case "reps":
            return countOf(pb.value, "rep")
        case "rounds":
            return countOf(pb.value, "round")
        default:
            return formatNumber(pb.value)
    }
}

/** "Most reps · 12 reps". */
export const formatPB = (pb: Pick<PB, "field" | "value" | "metric" | "label">, units: Units = DEFAULT_UNITS): string =>
    `${pb.label} · ${formatPbValue(pb, units)}`

/**
 * A session's headline number: "320 touches", "320 reps & touches",
 * "7/10 on target", "150 reps", "2.4 km", "4,200 kg". Null when there is none.
 */
export const formatHighlight = (highlight: Highlight | null | undefined, units: Units = DEFAULT_UNITS): string | null => {
    if (!highlight) return null
    const { kind, value } = highlight
    switch (kind) {
        case "touches":
            return countOf(value, "touch", "touches")
        case "reps_touches":
            return `${formatNumber(value)} reps & touches`
        case "on_target":
            return highlight.of != null ? `${formatNumber(value)}/${formatNumber(highlight.of)} on target` : `${formatNumber(value)} on target`
        case "reps":
            return countOf(value, "rep")
        case "distance":
            return formatDistance(value, units.units_distance)
        case "volume":
            return formatWeight(value, units.units_weight)
        default:
            return formatNumber(value)
    }
}

/** "12 Mar", "12 Mar 2025" when not this year. For a "YYYY-MM-DD". */
export const formatDay = (date: string, today?: string): string => {
    const [y, m, d] = date.split("-").map(Number)
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    const thisYear = today ? Number(today.slice(0, 4)) : new Date().getFullYear()
    return y === thisYear ? `${d} ${months[m - 1]}` : `${d} ${months[m - 1]} ${y}`
}

/** "Today", "Yesterday", "Mon 12 Mar"… for a "YYYY-MM-DD" against `today`. */
export const formatRelativeDay = (date: string, today: string): string => {
    if (date === today) return "Today"
    const [ty, tm, td] = today.split("-").map(Number)
    const [y, m, d] = date.split("-").map(Number)
    const diff = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86_400_000)
    if (diff === 1) return "Yesterday"
    const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
    return `${weekday} ${formatDay(date, today)}`
}

/** "March 2026" for "2026-03". */
export const formatMonth = (month: string): string => {
    const [y, m] = month.split("-").map(Number)
    const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    return `${names[m - 1]} ${y}`
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** "Sat 6 Dec", "Sat 6 Dec 2025" when not this year. For a "YYYY-MM-DD". */
export const formatWeekdayDay = (date: string, today?: string): string => {
    const [y, m, d] = date.split("-").map(Number)
    return `${WEEKDAY_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${formatDay(date, today)}`
}

/** "6:30 pm" for an ISO instant, on the clock of `timeZone`. */
export const formatTimeIn = (iso: string, timeZone: string): string => {
    const instant = new Date(iso)
    if (Number.isNaN(instant.getTime())) return ""
    try {
        return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
            .format(instant)
            .replace(/\s?([ap])\.?m\.?/i, (_, half: string) => ` ${half.toLowerCase()}m`)
    } catch {
        return ""
    }
}

/** "Mar 2026" for a "YYYY-MM-DD" (or "YYYY-MM"). */
export const formatMonthShort = (date: string): string => {
    const [y, m] = date.split("-").map(Number)
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    return `${months[m - 1]} ${y}`
}
