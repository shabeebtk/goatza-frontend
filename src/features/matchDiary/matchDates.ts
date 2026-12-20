/**
 * How the diary writes a day, everywhere: "Sat 19 Dec". Day before month, the
 * month as a word, so it is never read as a US date. The year is added only
 * when it isn't this one. One helper, so two screens can't disagree.
 *
 * The input is always a calendar day ("YYYY-MM-DD"), never an instant: it has
 * no time zone, and dayjs reads it as that day wherever the phone is.
 */

import dayjs from "dayjs"

const withYear = (date: string, format: string): string => {
    const day = dayjs(date)
    if (!day.isValid()) return ""
    return day.format(day.year() === dayjs().year() ? format : `${format} YYYY`)
}

/** "Sat 19 Dec", or "Sat 20 Dec 2025" from another year. */
export const formatMatchDay = (date: string): string => withYear(date, "ddd D MMM")

/** "19 Dec", for a line that already has a lot on it. */
export const formatMatchDayShort = (date: string): string => withYear(date, "D MMM")

/** "19 December 2026", for a screen reader. */
export const formatMatchDayLong = (date: string): string => {
    const day = dayjs(date)
    return day.isValid() ? day.format("D MMMM YYYY") : ""
}

/** "19 Dec 2026", always with its year: a record read years later. */
export const formatMatchDate = (date: string): string => {
    const day = dayjs(date)
    return day.isValid() ? day.format("D MMM YYYY") : ""
}

/** "4:30 PM" from the API's "16:30:00". */
export const formatKickoff = (time: string | null | undefined): string => {
    if (!time) return ""
    const [hours, minutes] = time.split(":").map(Number)
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return ""
    return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`
}

/** How far off a fixture is: "Today 4:30 PM", "Tomorrow", "in 3 days". "" once its day has passed. */
export const matchCountdown = (
    date: string,
    kickoff: string | null | undefined,
    now: dayjs.Dayjs = dayjs()
): string => {
    const days = dayjs(date).startOf("day").diff(now.startOf("day"), "day")
    if (!Number.isFinite(days) || days < 0) return ""
    const time = formatKickoff(kickoff)
    if (days === 0) return time ? `Today ${time}` : "Today"
    if (days === 1) return time ? `Tomorrow ${time}` : "Tomorrow"
    return `in ${days} days`
}

/** Whether a result can exist yet: from kick-off, or from the day itself when no time was set. */
export const hasKickedOff = (
    date: string,
    kickoff: string | null | undefined,
    now: dayjs.Dayjs = dayjs()
): boolean => !now.isBefore(dayjs(kickoff ? `${date}T${kickoff}` : date))
