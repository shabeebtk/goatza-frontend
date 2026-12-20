/**
 * Match diary — display copy and the small formatting rules.
 *
 * Kept out of `types.ts` (which mirrors the API) and out of the components, so
 * the diary list, the summary block and the Stage 6 form all print the same
 * words for the same enum value.
 *
 * No colours here, ever. `resultTone` returns a semantic tone name and the CSS
 * module decides what that looks like — a hex in this file would be a colour
 * that cannot follow the theme into dark mode.
 */

import type {
    GoalMethod,
    MatchEntry,
    MatchEntryStat,
    MatchFormat,
    MatchHighlight,
    MatchResult,
    MatchType,
    StatValueType,
    VenueType,
} from "./types"

export const MATCH_TYPE_LABELS: Record<MatchType, string> = {
    league: "League",
    tournament: "Tournament",
    friendly: "Friendly",
    school_college: "School / College",
    practice: "Practice",
    other: "Other",
}

export const MATCH_FORMAT_LABELS: Record<MatchFormat, string> = {
    eleven: "11-a-side",
    seven: "7-a-side",
    five: "5-a-side",
    other: "Other",
}

export const VENUE_TYPE_LABELS: Record<VenueType, string> = {
    home: "Home",
    away: "Away",
    neutral: "Neutral",
}

/** Beside a date on a card, where "Home" would push the rest off the line. */
export const VENUE_TYPE_LETTERS: Record<VenueType, string> = {
    home: "H",
    away: "A",
    neutral: "N",
}

export const GOAL_METHOD_LABELS: Record<GoalMethod, string> = {
    right_foot: "Right foot",
    left_foot: "Left foot",
    header: "Header",
    penalty: "Penalty",
    free_kick: "Free kick",
    other: "Other",
}

export const HIGHLIGHT_LABELS: Record<MatchHighlight, string> = {
    hat_trick: "Hat-trick",
    player_of_match: "Player of the match",
    clean_sheet: "Clean sheet",
    captain: "Captain",
    penalty_win: "Won on pens",
}

/** The short form, for a chip on a card that has room for two. */
export const HIGHLIGHT_SHORT_LABELS: Record<MatchHighlight, string> = {
    ...HIGHLIGHT_LABELS,
    player_of_match: "MOTM",
}

export const HIGHLIGHT_ICONS: Record<MatchHighlight, string> = {
    hat_trick: "mdi:soccer",
    player_of_match: "mdi:star-circle",
    clean_sheet: "mdi:shield-check",
    captain: "mdi:alpha-c-circle",
    penalty_win: "mdi:bullseye-arrow",
}

/**
 * The live pill's words for a score: "Win", "Draw", "Loss", and "Won on pens"
 * when the shootout decided it.
 */
export const scoreResultLabel = (result: MatchResult, onPenalties: boolean): string => {
    if (result === "win") return onPenalties ? "Won on pens" : "Win"
    if (result === "loss") return onPenalties ? "Lost on pens" : "Loss"
    return result === "draw" ? "Draw" : ""
}

/**
 * `na` is an EMPTY STRING on purpose.
 *
 * "Not applicable" is a database value, not something to print on a match card.
 * A friendly nobody kept score in has no result, and the right rendering of
 * that is no chip at all — callers check for the empty string and skip.
 */
export const MATCH_RESULT_LABELS: Record<MatchResult, string> = {
    win: "Won",
    loss: "Lost",
    draw: "Drawn",
    na: "",
}

/** The tones a result chip can take. The CSS module maps each to a token. */
export type ResultTone = "win" | "loss" | "draw" | "neutral"

/**
 * The semantic tone for a result.
 *
 * Deliberately a name and not a colour: this same function feeds the diary row,
 * the summary block and (later) the showcased profile card, and all three have
 * to keep agreeing across light and dark mode. Only the CSS knows the values.
 */
export const resultTone = (result: MatchResult): ResultTone =>
    result === "na" ? "neutral" : result

/**
 * A stat value as it should read.
 *
 * Everything arrives as a decimal because every stat shares one column, so an
 * integer stat has to be trimmed back here — "2 goals", never "2.00 goals".
 * A decimal stat keeps its meaningful digits and loses the trailing zeros, so
 * 10.50 reads as "10.5" and 10.00 as "10".
 */
export const formatStatValue = (
    value: number,
    valueType: StatValueType
): string => {
    if (!Number.isFinite(value)) return "—"
    if (valueType === "integer") return String(Math.round(value))
    // Two decimals is the column's precision; parseFloat drops trailing zeros.
    return String(parseFloat(value.toFixed(2)))
}

/**
 * A best-effort singular for a stat name, at a total of exactly one.
 *
 * Best-effort is the honest description. Names are authored by whoever seeds a
 * sport's catalog and the catalog stores no singular form, so this handles
 * English's two common plural endings and nothing else, on whichever word is
 * plural: "Clean sheets" and "Goals" on the last, "Shots on target" and "Balls
 * bowled" on the first.
 */
export const singularStatName = (name: string): string => {
    const singularWord = (word: string): string => {
        if (/(s|x|z|ch|sh)es$/i.test(word)) return word.slice(0, -2)
        if (/s$/i.test(word) && !/ss$/i.test(word)) return word.slice(0, -1)
        return word
    }

    const words = name.split(" ")
    const pluralIndex = /s$/i.test(words[words.length - 1]) ? words.length - 1 : 0

    return words
        .map((word, index) => (index === pluralIndex ? singularWord(word) : word))
        .join(" ")
}

/**
 * A stat's name beside a number: "1 Goal", "2 Goals". The catalog's own singular
 * wins; `singularStatName` is the guess for a row seeded before it had one.
 */
export const statNameFor = (
    stat: { name: string; name_singular?: string },
    value: number
): string =>
    value === 1 ? stat.name_singular || singularStatName(stat.name) : stat.name

/**
 * One logged stat as a phrase: "2 Goals", "1 Shot on target", "10.5km". A unit
 * is a symbol, so it butts up against the number and stands in for the name.
 */
export const statPhrase = (stat: MatchEntryStat): string => {
    const value = formatStatValue(stat.value, stat.value_type)
    if (stat.unit) return `${value}${stat.unit}`
    return `${value} ${statNameFor(stat, stat.value)}`
}

/** What the player logged for one stat by name, or 0: "goals", "assists". */
export const loggedStat = (entry: Pick<MatchEntry, "stats">, name: string): number =>
    entry.stats.find((stat) => stat.name.trim().toLowerCase() === name)?.value ?? 0

/**
 * Integer ball count → cricket overs notation. 27 becomes "4.3".
 *
 * This is the display half of a decision made in the backend seed
 * (`matches/management/commands/seed_match_stat_fields.py`): the catalog stores
 * "Balls bowled", not overs, because overs notation is not a decimal. 4.3 means
 * four overs and three balls, so summing overs as decimals produces wrong
 * season totals — 4.3 + 4.3 would come out as 8.6 rather than 9.0. The integer
 * ball count is the one number that adds up; this turns it back into the
 * notation a cricketer reads.
 */
export const formatOvers = (balls: number): string => {
    if (!Number.isFinite(balls) || balls < 0) return "0"
    const whole = Math.floor(balls / 6)
    const remainder = Math.floor(balls % 6)
    return remainder === 0 ? String(whole) : `${whole}.${remainder}`
}

/**
 * The catalog name of cricket's ball count, matched case-insensitively.
 *
 * This is the ONE place in the frontend that knows a sport-specific stat by
 * name, and it is here rather than in a component for that reason: the seed
 * command chose to store balls and the display rule that undoes it belongs
 * beside `formatOvers`, not scattered across whichever screens have room to
 * apply it. Nothing breaks if an admin renames the field — the stat simply
 * reads as a ball count again, which is what the column actually holds.
 */
const BALLS_BOWLED_STAT = "balls bowled"

/**
 * A stat as the DETAIL modal shows it — value, its unit, and the label above.
 *
 * Separate from what a diary card renders, and deliberately so. A card's stat
 * line prints the number the column holds ("27 Balls bowled") and stays honest.
 * The modal has room to name the notation a cricketer actually reads, so 27
 * balls becomes "4.3" under "Overs" — see `formatOvers` for why the two are not
 * the same number.
 */
export const statDetail = (
    stat: MatchEntryStat
): { value: string; unit: string; label: string } =>
    stat.name.trim().toLowerCase() === BALLS_BOWLED_STAT
        ? { value: formatOvers(stat.value), unit: "", label: "Overs" }
        : {
            value: formatStatValue(stat.value, stat.value_type),
            unit: stat.unit,
            label: statNameFor(stat, stat.value),
        }

/**
 * "Riverside vs City FC", or "vs City FC" when no team was given. One of the two
 * alone, or "Match", for an entry that names neither.
 */
export const matchTitle = (match: {
    team_display: string
    opponent_name: string
}): string => {
    const team = match.team_display.trim()
    const opponent = match.opponent_name.trim()
    if (opponent) return team ? `${team} vs ${opponent}` : `vs ${opponent}`
    return team || "Match"
}

/** "1 match", "2 matches": a count and its word, everywhere one is printed. */
export const countOf = (count: number, one: string, many: string): string =>
    `${count} ${count === 1 ? one : many}`

/** The opponent alone, for a heading: one is optional, and "a match" there reads as a typo. */
export const opponentHeading = (opponentName: string): string =>
    opponentName.trim() || "Match"
