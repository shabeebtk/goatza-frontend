/**
 * The finish step's Start and End, pure: FinishStep renders them, the tests
 * call these directly.
 *
 * Both are pre-filled in the TRAINING zone with when the player tapped Start
 * (session.startedAt) and Finish (finishedAt), as a date and an "HH:MM" each.
 *
 * - **Untouched**, the exact instants are sent (to the millisecond, not the
 *   minute the boxes show) and the duration is today's value: the time the
 *   session ran, Start tap to Finish tap. (There is no session-wide pause;
 *   only a set's timer pauses, and that never stopped the session's clock.)
 * - **Changed** (either box of either field), a changed field is read back
 *   from its boxes, the untouched one keeps its exact instant, and the
 *   duration is end − start.
 *
 * The four rules, whatever was changed (the server keeps the 12 h and the
 * future rule too, with a 5 min grace; this one is stricter, 1 min):
 * - the end after the start, and at least 1 minute after;
 * - at most 12 hours;
 * - the end not in the future (1 minute grace);
 * - the start not more than 2 days before now.
 */

import { instantFromLocal, localDateIn } from "../../utils/localDate"
import { clockIn } from "../SessionEditor/sessionDraft"

export const FINISH_LIMITS = {
    minSeconds: 60,
    /** DURATION_MAX_SECONDS: the server's MAX_DURATION. */
    maxSeconds: 43_200,
    futureGraceMs: 60_000,
    startMaxAgeMs: 2 * 86_400_000,
} as const

export const FINISH_MESSAGES = {
    missing: "Choose a date and time.",
    startTooOld: "The start can be at most 2 days ago.",
    endInFuture: "The end can't be in the future.",
    endBeforeStart: "The end must be after the start.",
    tooShort: "A session is at least 1 minute long.",
    tooLong: "A session can be at most 12 hours long.",
} as const

/** The boxes: "YYYY-MM-DD" and "HH:MM", in the training zone. */
export type FinishTimes = { startDate: string; startTime: string; endDate: string; endTime: string }

export type FinishErrors = { start: string | null; end: string | null }

export type ResolvedFinish = {
    /** Null when the boxes don't name a time (a cleared input). */
    startedAt: number | null
    endedAt: number | null
    /** Either field differs from what it was pre-filled with. */
    changed: boolean
    durationSeconds: number
    errors: FinishErrors
    valid: boolean
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
// A native time input gives "HH:MM" (and ":SS" with a step under a minute).
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/

export const prefillFinishTimes = (startedAt: number, finishedAt: number, timeZone: string): FinishTimes => ({
    startDate: localDateIn(timeZone, startedAt),
    startTime: clockIn(timeZone, startedAt),
    endDate: localDateIn(timeZone, finishedAt),
    endTime: clockIn(timeZone, finishedAt),
})

const readInstant = (date: string, time: string, timeZone: string): number | null => {
    if (!DATE_RE.test(date) || !TIME_RE.test(time)) return null
    const instant = instantFromLocal(date, time.slice(0, 5), timeZone).getTime()
    return Number.isFinite(instant) ? instant : null
}

/** The earliest start date the Start box offers: 2 days back, in the zone. */
export const earliestStartDate = (timeZone: string, now: number): string =>
    localDateIn(timeZone, now - FINISH_LIMITS.startMaxAgeMs)

export const resolveFinishTimes = ({
    times,
    initial,
    startedAt,
    finishedAt,
    timeZone,
    now,
}: {
    times: FinishTimes
    /** What the boxes were pre-filled with (prefillFinishTimes). */
    initial: FinishTimes
    startedAt: number
    finishedAt: number
    timeZone: string
    now: number
}): ResolvedFinish => {
    const startChanged = times.startDate !== initial.startDate || times.startTime !== initial.startTime
    const endChanged = times.endDate !== initial.endDate || times.endTime !== initial.endTime
    const changed = startChanged || endChanged

    const start = startChanged ? readInstant(times.startDate, times.startTime, timeZone) : startedAt
    const end = endChanged ? readInstant(times.endDate, times.endTime, timeZone) : finishedAt

    const errors: FinishErrors = { start: null, end: null }
    if (start == null) errors.start = FINISH_MESSAGES.missing
    else if (start < now - FINISH_LIMITS.startMaxAgeMs) errors.start = FINISH_MESSAGES.startTooOld

    if (end == null) errors.end = FINISH_MESSAGES.missing
    else if (end > now + FINISH_LIMITS.futureGraceMs) errors.end = FINISH_MESSAGES.endInFuture
    else if (start != null) {
        const span = end - start
        if (span <= 0) errors.end = FINISH_MESSAGES.endBeforeStart
        else if (span < FINISH_LIMITS.minSeconds * 1000) errors.end = FINISH_MESSAGES.tooShort
        else if (span > FINISH_LIMITS.maxSeconds * 1000) errors.end = FINISH_MESSAGES.tooLong
    }

    const ran = Math.max(0, Math.round((finishedAt - startedAt) / 1000))
    const durationSeconds = !changed
        ? ran
        : start != null && end != null
          ? Math.max(0, Math.round((end - start) / 1000))
          : 0

    return { startedAt: start, endedAt: end, changed, durationSeconds, errors, valid: !errors.start && !errors.end }
}
