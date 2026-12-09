/**
 * The choices the settings screen and the setup flow share.
 */

import type { Catalog, CatalogRow } from "../types"
import { covers } from "./sports"

export const REST_CHOICES = [30, 45, 60, 90, 120, 180] as const

/** Mon = 0 … Sun = 6, the server's numbering. */
export const WEEKDAYS = [
    { value: 0, short: "Mon", label: "Monday" },
    { value: 1, short: "Tue", label: "Tuesday" },
    { value: 2, short: "Wed", label: "Wednesday" },
    { value: 3, short: "Thu", label: "Thursday" },
    { value: 4, short: "Fri", label: "Friday" },
    { value: 5, short: "Sat", label: "Saturday" },
    { value: 6, short: "Sun", label: "Sunday" },
] as const

/** "6:00 pm" or "18:00", as this phone's locale writes times. */
export const formatReminderTime = (hhmm: string, locale?: string): string => {
    const [h, m] = hhmm.split(":").map(Number)
    return new Date(Date.UTC(2000, 0, 1, h || 0, m || 0)).toLocaleTimeString(locale, {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
    })
}

/** Half-hour slots 05:00 … 23:30; `current` joins them when it is off the grid. */
export const reminderTimeOptions = (current?: string | null, locale?: string) => {
    const slots: string[] = []
    for (let minutes = 5 * 60; minutes <= 23 * 60 + 30; minutes += 30) {
        slots.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`)
    }
    if (current && /^\d{2}:\d{2}$/.test(current) && !slots.includes(current)) {
        slots.push(current)
        slots.sort()
    }
    return slots.map((value) => ({ value, label: formatReminderTime(value, locale) }))
}

/** A catalog row covers one of the player's sports (or every sport). */
export const coversAny = (row: Pick<CatalogRow, "sport_ids">, sportIds: string[]): boolean =>
    sportIds.length === 0 || row.sport_ids.length === 0 || sportIds.some((id) => covers(row.sport_ids, id))

export const playerSportIds = (catalog: Catalog | undefined): string[] =>
    (catalog?.sports ?? []).map((sport) => sport.id)

export const primarySportId = (catalog: Catalog | undefined): string | null =>
    catalog?.sports.find((sport) => sport.is_primary)?.id ?? catalog?.sports[0]?.id ?? null

/** "Ball" preselected for a footballer: the equipment keys a sport starts with. */
export const defaultEquipmentFor = (catalog: Catalog | undefined): string[] => {
    const sport = catalog?.sports.find((row) => row.is_primary) ?? catalog?.sports[0]
    if (!sport) return []
    const ball = catalog?.equipment.find((row) => row.key === "ball" && covers(row.sport_ids, sport.id))
    return ball ? [ball.key] : []
}

/** "Every day", "Weekdays", "Weekends" or "Mon, Wed, Fri" (Mon = 0 … Sun = 6). */
export const formatReminderDays = (days: number[]): string => {
    const set = [...new Set(days)].filter((day) => day >= 0 && day <= 6).sort((a, b) => a - b)
    if (set.length === 0) return "No days"
    if (set.length === 7) return "Every day"
    if (set.join() === "0,1,2,3,4") return "Weekdays"
    if (set.join() === "5,6") return "Weekends"
    return set.map((day) => WEEKDAYS[day].short).join(", ")
}
