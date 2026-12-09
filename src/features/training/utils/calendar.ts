/**
 * The history calendar's month arithmetic. Pure: "YYYY-MM" months and
 * "YYYY-MM-DD" days, no Date objects leaking out, no device zone.
 */

import type { WeekDay } from "../types"
import { weekdayOf } from "./localDate"

const pad2 = (n: number) => String(n).padStart(2, "0")

export const monthOf = (date: string): string => date.slice(0, 7)

/** "2026-12" moved by `delta` months. */
export const shiftMonth = (month: string, delta: number): string => {
    const [y, m] = month.split("-").map(Number)
    const index = y * 12 + (m - 1) + delta
    return `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`
}

export const daysInMonth = (month: string): number => {
    const [y, m] = month.split("-").map(Number)
    return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/**
 * The month as Monday-first weeks: each week is seven cells, a "YYYY-MM-DD"
 * or null for the days outside the month.
 */
export const monthGrid = (month: string): (string | null)[][] => {
    const first = `${month}-01`
    const lead = weekdayOf(first)
    const cells: (string | null)[] = Array.from({ length: lead }, () => null)
    for (let day = 1; day <= daysInMonth(month); day += 1) cells.push(`${month}-${pad2(day)}`)
    while (cells.length % 7 !== 0) cells.push(null)
    const weeks: (string | null)[][] = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
    return weeks
}

export const monthTotals = (days: WeekDay[]): { sessions: number; matches: number } =>
    days.reduce(
        (totals, day) => ({ sessions: totals.sessions + day.training, matches: totals.matches + day.matches }),
        { sessions: 0, matches: 0 }
    )

/** "2 sessions · 1 match", only the parts that are there. */
export const dayLabel = (day: Pick<WeekDay, "training" | "matches">): string => {
    const parts: string[] = []
    if (day.training > 0) parts.push(`${day.training} ${day.training === 1 ? "session" : "sessions"}`)
    if (day.matches > 0) parts.push(`${day.matches} ${day.matches === 1 ? "match" : "matches"}`)
    return parts.join(" · ")
}
