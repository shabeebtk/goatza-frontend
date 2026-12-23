/**
 * The words and numbers every challenge surface prints: the dates, the time
 * line, the progress line, the players. Pure, so the tests pin them.
 *
 * A challenge's days are "YYYY-MM-DD" on the player's own calendar (the
 * server counts them in the training timezone), so they are read as calendar
 * dates, never through `new Date()`.
 */

import { formatCount, unitFor } from "./badgeFormat"
import type { ChallengeView } from "./types"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

const parts = (date: string) => {
    const [y, m, d] = date.split("-").map(Number)
    return { y, m: MONTHS[m - 1] ?? "", d }
}

/**
 * "1–31 Jan", "28 Jan – 3 Feb", "12 Mar" for one day; the year joins when it
 * isn't `today`'s ("1–31 Jan 2027"), and both years when they differ.
 */
export const challengeDates = (startsOn: string, endsOn: string, today?: string): string => {
    const start = parts(startsOn)
    const end = parts(endsOn)
    const thisYear = today ? Number(today.slice(0, 4)) : new Date().getFullYear()
    if (start.y !== end.y) return `${start.d} ${start.m} ${start.y} – ${end.d} ${end.m} ${end.y}`
    const year = end.y === thisYear ? "" : ` ${end.y}`
    if (startsOn === endsOn) return `${end.d} ${end.m}${year}`
    if (start.m === end.m) return `${start.d}–${end.d} ${end.m}${year}`
    return `${start.d} ${start.m} – ${end.d} ${end.m}${year}`
}

export type ChallengePhase = "active" | "upcoming" | "past"

/** Running (days_left set), not started yet (starts_in_days set), or over. */
export const challengePhase = (challenge: Pick<ChallengeView, "days_left" | "starts_in_days">): ChallengePhase =>
    challenge.days_left !== null ? "active" : challenge.starts_in_days !== null ? "upcoming" : "past"

/** "12 days left", "1 day left", "Last day", "Starts in 5 days", "Starts tomorrow", "Ended". */
export const challengeTimeLine = (challenge: Pick<ChallengeView, "days_left" | "starts_in_days">): string => {
    const { days_left: left, starts_in_days: startsIn } = challenge
    if (left !== null) {
        if (left <= 0) return "Last day"
        return left === 1 ? "1 day left" : `${formatCount(left)} days left`
    }
    if (startsIn !== null) {
        if (startsIn <= 1) return "Starts tomorrow"
        return `Starts in ${formatCount(startsIn)} days`
    }
    return "Ended"
}

export type ChallengeTimeTone = "running" | "urgent" | "upcoming" | "ended"

/**
 * How the time chip reads: urgent on the last two days of a running challenge
 * ("2 days left", "1 day left", "Last day"), quiet once it is over. The words
 * are always challengeTimeLine's, so the colour is never the only signal.
 */
export const challengeTimeTone = (challenge: Pick<ChallengeView, "days_left" | "starts_in_days">): ChallengeTimeTone => {
    const phase = challengePhase(challenge)
    if (phase === "active") return (challenge.days_left ?? 0) <= 2 ? "urgent" : "running"
    return phase === "upcoming" ? "upcoming" : "ended"
}

/** 0..1 towards the target. */
export const challengeProgress = (value: number | null | undefined, target: number): number => {
    if (typeof value !== "number" || !Number.isFinite(value) || target <= 0) return 0
    return Math.min(1, Math.max(0, value / target))
}

/**
 * "6 / 12 sessions" ("1 / 1 match" when the target is 1). The value stops
 * at the target: past it, the challenge is done and the line says so.
 */
export const challengeProgressLine = (
    challenge: { value: number | null; target: number; unit: string; unit_singular: string },
): string => {
    const value = Math.min(Math.max(0, challenge.value ?? 0), challenge.target)
    const unit = unitFor(challenge.target, challenge.unit, challenge.unit_singular)
    return `${formatCount(value)} / ${formatCount(challenge.target)}${unit ? ` ${unit}` : ""}`
}

/** "1,250 players", "1 player". */
export const participantsLine = (count: number): string =>
    `${formatCount(count)} ${count === 1 ? "player" : "players"}`

export type ChallengeStatus = "completed" | "joined" | "open"

/** Completed, joined and still going, or not joined. */
export const challengeStatus = (challenge: Pick<ChallengeView, "joined" | "completed_at">): ChallengeStatus =>
    challenge.completed_at ? "completed" : challenge.joined ? "joined" : "open"

/** Joining is offered while it isn't over and the player isn't in it. */
export const canJoin = (challenge: Pick<ChallengeView, "joined" | "days_left" | "starts_in_days">): boolean =>
    !challenge.joined && challengePhase(challenge) !== "past"

/** Leaving is offered while joined, not completed, and not over. */
export const canLeave = (
    challenge: Pick<ChallengeView, "joined" | "completed_at" | "days_left" | "starts_in_days">,
): boolean => challengeStatus(challenge) === "joined" && challengePhase(challenge) !== "past"

export const CHALLENGE_FALLBACK_ICON = "mdi:flag-checkered"

/**
 * The edit toast's challenge words: "Challenge complete: January Kickoff"
 * ("+1 more" when an edit completed several), or "" when none completed now.
 */
export const challengeToastLine = (challenges: { name: string; completed_now: boolean }[] = []): string => {
    const done = challenges.filter((challenge) => challenge.completed_now)
    if (done.length === 0) return ""
    const more = done.length > 1 ? ` +${done.length - 1} more` : ""
    return `Challenge complete: ${done[0].name}${more}`
}
