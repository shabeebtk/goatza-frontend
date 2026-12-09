/**
 * Program words. Pure: no React, no clock (a date is passed in).
 *
 * A program day is named "Week 2 · Day 1" everywhere: the list, the program
 * page, the home card, the live session's name and the done screen.
 */

import type { ProgramDetail, ProgramDay, ProgramItem, ProgramSummary, ProgramWeek } from "../types"
import { formatDay, plural } from "./format"
import { localDateIn } from "./localDate"

/** What starting a program day needs to know about the day. */
export type ProgramDayStart = { id: string; week: number; order: number }

/** "Week 2 · Day 1". */
export const programDayLabel = (day: { week: number; order: number }): string =>
    `Week ${day.week} · Day ${day.order}`

/** The live session's name: "Kickstart · Week 1 · Day 2". */
export const programSessionName = (programName: string, day: { week: number; order: number }): string =>
    `${programName.trim() || "Program"} · ${programDayLabel(day)}`

/** "4 weeks · 3 days a week · ~25 min" (the minutes only when known). */
export const programMetaLine = (item: Pick<ProgramItem, "weeks_count" | "days_per_week" | "estimated_minutes">): string => {
    const parts = [
        `${item.weeks_count} ${plural(item.weeks_count, "week")}`,
        `${item.days_per_week} ${plural(item.days_per_week, "day")} a week`,
    ]
    if (item.estimated_minutes) parts.push(`~${item.estimated_minutes} min`)
    return parts.join(" · ")
}

/** "5 of 12 days". */
export const programProgressLabel = (done: number, total: number): string =>
    `${done} of ${total} ${plural(total, "day")}`

/** The bar's fill, 0–1: the server's `progress` (a completed program reads 1, skipped days and all). */
export const programProgressValue = (summary: Pick<ProgramSummary, "progress">): number =>
    Math.min(1, Math.max(0, Number.isFinite(summary.progress) ? summary.progress : 0))

/** The enrollment's state as the pages use it. `completed` on a list row is always false: `status` says it. */
export type ProgramStatus = "none" | "active" | "completed"

export const programStatus = (item: Pick<ProgramItem, "enrollment">): ProgramStatus => {
    const enrollment = item.enrollment
    if (!enrollment) return "none"
    if (enrollment.status === "completed" || enrollment.completed) return "completed"
    if (enrollment.status === "active") return "active"
    return "none"
}

/** "Completed 12 Mar", the date in the player's zone. */
export const completedLabel = (completedAt: string | null | undefined, timeZone: string, today?: string): string | null => {
    if (!completedAt) return null
    const instant = new Date(completedAt)
    if (Number.isNaN(instant.getTime())) return null
    return `Completed ${formatDay(localDateIn(timeZone, instant), today)}`
}

/** The week that opens first: the current day's, else the first with a day not done, else the first. */
export const currentWeekNumber = (detail: Pick<ProgramDetail, "weeks" | "enrollment">): number | null => {
    if (detail.weeks.length === 0) return null
    const current = detail.enrollment?.current_day
    if (current && detail.weeks.some((week) => week.number === current.week)) return current.week
    const open = detail.weeks.find((week) => week.days.some((day) => day.state === "current"))
    return (open ?? detail.weeks[0]).number
}

/** The day the footer starts, from the page: the enrollment's current day, found in the weeks. */
export const findProgramDay = (
    detail: Pick<ProgramDetail, "weeks">,
    dayId: string
): { week: ProgramWeek; day: ProgramDay } | null => {
    for (const week of detail.weeks) {
        const day = week.days.find((row) => row.id === dayId)
        if (day) return { week, day }
    }
    return null
}

/** A day's state, as an icon and a word (never colour alone). */
export const PROGRAM_DAY_STATE: Record<string, { icon: string; word: string }> = {
    done: { icon: "mdi:check-circle", word: "Done" },
    skipped: { icon: "mdi:debug-step-over", word: "Skipped" },
    current: { icon: "mdi:circle-slice-8", word: "Today's day" },
    upcoming: { icon: "mdi:circle-outline", word: "Upcoming" },
}

export const programDayState = (state: string) => PROGRAM_DAY_STATE[state] ?? PROGRAM_DAY_STATE.upcoming

/** Text with blank lines between paragraphs → the paragraphs. */
export const paragraphs = (text: string): string[] =>
    text
        .split(/\n\s*\n/)
        .map((part) => part.trim())
        .filter(Boolean)
