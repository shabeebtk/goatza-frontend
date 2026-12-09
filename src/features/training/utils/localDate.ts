/**
 * Calendar days in the player's training time zone, with no date library.
 *
 * A session's `local_date` is the day in the zone the player trains in
 * (settings.timezone), NOT the phone's day and NOT UTC: the streak and the
 * calendar are counted in it on the server too.
 *
 * - `trainingTimeZone(settings)`: settings.timezone → the phone's zone → "Asia/Kolkata".
 * - `todayIn(tz)`, `localDateIn(tz, instant)`: "YYYY-MM-DD" via Intl "en-CA".
 * - `instantFromLocal(date, "HH:MM", tz)`: the instant a wall-clock time in
 *   `tz` names. A guess (that wall time read as UTC), then corrected by the
 *   zone's offset at the guess and checked again, so it holds across DST.
 */

export const FALLBACK_TIME_ZONE = "Asia/Kolkata"

const isValidZone = (zone: string | null | undefined): zone is string => {
    if (!zone) return false
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone })
        return true
    } catch {
        return false
    }
}

/** The phone's own zone, or null. */
export const deviceTimeZone = (): string | null => {
    try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
        return isValidZone(zone) ? zone : null
    } catch {
        return null
    }
}

export const trainingTimeZone = (settings?: { timezone?: string | null } | null): string => {
    if (isValidZone(settings?.timezone)) return settings!.timezone as string
    return deviceTimeZone() ?? FALLBACK_TIME_ZONE
}

/** "YYYY-MM-DD" of `instant` in `tz`. */
export const localDateIn = (tz: string, instant: Date | number = new Date()): string =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(instant)

export const todayIn = (tz: string): string => localDateIn(tz, new Date())

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number }

const partsIn = (tz: string, instant: number): Parts => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    }).formatToParts(instant)
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
    return {
        year: get("year"),
        month: get("month"),
        day: get("day"),
        hour: get("hour") % 24,
        minute: get("minute"),
        second: get("second"),
    }
}

/** The zone's offset from UTC at `instant`, in ms (IST is +19,800,000). */
const offsetAt = (tz: string, instant: number): number => {
    const p = partsIn(tz, instant)
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
    return asUtc - Math.floor(instant / 1000) * 1000
}

/** The instant "`date` `time`" names in `tz`. `time` is "HH:MM". */
export const instantFromLocal = (date: string, time: string, tz: string): Date => {
    const [year, month, day] = date.split("-").map(Number)
    const [hour, minute] = time.split(":").map(Number)
    const wall = Date.UTC(year, month - 1, day, hour || 0, minute || 0)
    let instant = wall - offsetAt(tz, wall)
    // Once more at the corrected instant: the offset can differ across a DST edge.
    const second = wall - offsetAt(tz, instant)
    if (second !== instant) instant = second
    return new Date(instant)
}

/** Days between two "YYYY-MM-DD" (b − a). */
export const daysBetween = (a: string, b: string): number => {
    const [ay, am, ad] = a.split("-").map(Number)
    const [by, bm, bd] = b.split("-").map(Number)
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000)
}

/** "YYYY-MM-DD" plus `days`. */
export const addDays = (date: string, days: number): string => {
    const [y, m, d] = date.split("-").map(Number)
    const moved = new Date(Date.UTC(y, m - 1, d + days))
    return moved.toISOString().slice(0, 10)
}

/** 0 = Monday … 6 = Sunday, for a "YYYY-MM-DD". */
export const weekdayOf = (date: string): number => {
    const [y, m, d] = date.split("-").map(Number)
    return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}
