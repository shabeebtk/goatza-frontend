/**
 * The log form's small rules, with no React in them: what a tap on a stepper
 * does to a score, what "Started" says about minutes, which teams to offer, and
 * whether a form holds anything worth asking about.
 */

import dayjs from "dayjs"

import type { CareerEntry } from "@/features/career/types"

import {
    isScoreSet,
    type Appearance,
    type MatchEntryFormValues,
    type MatchFormat,
    type MatchStatField,
} from "../../types"
import type { TeamChoice } from "./diaryHints"

// ── Score ─────────────────────────────────────────────────────

/**
 * One tap of + or − on one side of a score, as `[this side, the other side]`.
 *
 * A first tap fills the blank other side with 0: "3–0" is three taps, not four,
 * and the player sees both numbers before saving. − on a blank is how 0 is said.
 */
export const stepScore = (
    current: string,
    other: string,
    direction: 1 | -1,
    max: number
): [string, string] => {
    const otherSide = other.trim() === "" ? "0" : other
    if (current.trim() === "") return [direction > 0 ? "1" : "0", otherSide]
    const next = Math.min(max, Math.max(0, Number(current) + direction))
    return [String(next), otherSide]
}

/** Digits only, two at most: what a score box accepts from the keypad. */
export const sanitizeScore = (raw: string): string => {
    const digits = raw.replace(/\D/g, "").slice(0, 2)
    return digits === "" ? "" : String(Number(digits))
}

export const isLevel = (
    values: Pick<MatchEntryFormValues, "team_score" | "opponent_score">
): boolean => isScoreSet(values) && Number(values.team_score) === Number(values.opponent_score)

// ── Minutes ───────────────────────────────────────────────────

/**
 * The minutes a starter most likely played, by format. "" where a guess would
 * be one: somebody who came on, and a format with no usual length.
 */
export const minutesFor = (appearance: Appearance | "", format: MatchFormat): string => {
    if (appearance !== "started") return ""
    if (format === "eleven") return "90"
    if (format === "seven" || format === "five") return "40"
    return ""
}

// ── Stats ─────────────────────────────────────────────────────

const named = (catalog: MatchStatField[] | undefined, name: string) =>
    catalog?.find((field) => field.name.trim().toLowerCase() === name)

/** The sport's Goals stat: the one the team's score holds a player to. */
export const goalsFieldOf = (catalog: MatchStatField[] | undefined) => named(catalog, "goals")

/** The sport's Assists stat. With Goals it shares the team's score (`statCaps`). */
export const assistsFieldOf = (catalog: MatchStatField[] | undefined) =>
    named(catalog, "assists")

export type StatCaps = { goals?: number; assists?: number }

/**
 * How high the quick Goals and Assists "+" may go: the server's two rules,
 * "my goals ≤ the team's score" and, for a sport with both stats, "my goals +
 * assists ≤ the team's score" (a player can't score and assist the same goal,
 * so each team goal gives them at most one of the two).
 *
 * `teamScore` null = no score yet (a fixture, a blank side, a sport with no
 * score): no limit. A cap can be below the current value when the score was
 * lowered afterwards; it is never below 0. Only the "+" reads it: typing is
 * never clamped, and a typed value over it is the form's error.
 */
export const statCaps = ({
    teamScore,
    goals,
    assists,
    hasBoth,
}: {
    teamScore: number | null
    goals: number
    assists: number
    hasBoth: boolean
}): StatCaps => {
    if (teamScore === null || !Number.isFinite(teamScore)) return {}
    if (!hasBoth) return { goals: Math.max(0, teamScore) }
    return {
        goals: Math.max(0, teamScore - assists),
        assists: Math.max(0, teamScore - goals),
    }
}

/**
 * Which stats the quick section leads with, and which wait in More details.
 * A sport with a score leads with Goals and Assists; any other with the three
 * its catalog marks primary.
 */
export const splitStats = (
    catalog: MatchStatField[],
    scored: boolean
): { quick: MatchStatField[]; more: MatchStatField[] } => {
    const quick = scored
        ? [goalsFieldOf(catalog), assistsFieldOf(catalog)].filter(
            (field): field is MatchStatField => field !== undefined
        )
        : catalog.filter((field) => field.is_primary)
    return { quick, more: catalog.filter((field) => !quick.includes(field)) }
}

// ── Teams ─────────────────────────────────────────────────────

/**
 * Was the player at this club on the day of the match? Career dates are
 * month-granular, so a stint that ended in June covers the whole of June.
 */
export const stintCoversDate = (stint: CareerEntry, date: string): boolean => {
    if (!date || date < stint.start_date) return false
    if (stint.is_current || !stint.end_date) return true
    return date <= dayjs(stint.end_date).endOf("month").format("YYYY-MM-DD")
}

/**
 * The team chips: recent teams first, then the clubs on the player's career
 * that fit this match. One chip per name; a club on the career wins over the
 * same name typed, because it is the one that links to the club's page.
 */
export const teamChoices = (
    recent: TeamChoice[],
    stints: CareerEntry[],
    { sportId, date }: { sportId: string; date: string }
): TeamChoice[] => {
    const clubs = stints
        .filter((stint) => stint.sport.id === sportId)
        .filter((stint) => stint.is_current || stintCoversDate(stint, date))
        // Two spells at one club: the one the match falls in.
        .sort((a, b) => Number(stintCoversDate(b, date)) - Number(stintCoversDate(a, date)))
        .map((stint) => ({ careerEntry: stint.id, name: stint.organization_name }))

    const choices: TeamChoice[] = []
    const add = (team: TeamChoice) => {
        const key = team.name.trim().toLowerCase()
        if (key && !choices.some((choice) => choice.name.trim().toLowerCase() === key)) {
            choices.push(team)
        }
    }
    for (const team of recent) {
        const club = clubs.find(
            (item) => item.name.trim().toLowerCase() === team.name.trim().toLowerCase()
        )
        add(club ?? team)
    }
    clubs.forEach(add)
    return choices
}

// ── Is there anything to lose? ────────────────────────────────

/** Blank rows say nothing: + then − leaves the form as it was. */
const meaningful = (values: MatchEntryFormValues) => ({
    ...values,
    stats: values.stats
        .filter((stat) => stat.value.trim() !== "")
        .sort((a, b) => a.stat_field_id.localeCompare(b.stat_field_id)),
    goals: values.goals.filter((goal) => goal.method || goal.minute.trim()),
})

/** Field by field, because `stats` and `goals` are arrays of objects. */
export const sameFormValues = (
    a: MatchEntryFormValues,
    b: MatchEntryFormValues
): boolean => {
    const left = meaningful(a)
    const right = meaningful(b)
    return (Object.keys(b) as (keyof MatchEntryFormValues)[]).every(
        (key) => JSON.stringify(left[key]) === JSON.stringify(right[key])
    )
}

/** Going back to Upcoming: everything only a played match has is cleared. */
export const PLAYED_ONLY_BLANK = {
    team_score: "",
    opponent_score: "",
    decided_on_penalties: false,
    team_penalties: "",
    opponent_penalties: "",
    result: "na",
    appearance: "",
    minutes_played: "",
    is_captain: false,
    is_player_of_match: false,
    self_rating: null,
    video_url: "",
    goals: [],
    stats: [],
} as const satisfies Partial<Record<keyof MatchEntryFormValues, unknown>>
