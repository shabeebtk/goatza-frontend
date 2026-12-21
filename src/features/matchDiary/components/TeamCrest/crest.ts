/**
 * What a team's crest shows: its initials and its colour. No React, so the
 * rules can be tested on their own and drawn the same on every screen.
 *
 * Nobody uploads a crest. A shield with "KFA" on it, always in the same colour
 * for the same opponent, is enough to tell two sides apart at a glance, and it
 * costs no request.
 */

export type CrestSide = "mine" | "opponent"

/** The player's own side is always the brand green: it reads as "us". */
export const MINE_CREST_COLOUR = "var(--color-brand)"

/**
 * Eight fixed colours for opponents. None is green or teal, which would read
 * as the player's own team, and white initials stay readable on every one of
 * them in both themes: they are fixed values, not theme tokens, because the
 * same opponent must look the same in light and dark.
 */
export const OPPONENT_CREST_COLOURS = [
    "#2563EB",
    "#DC2626",
    "#7C3AED",
    "#EA580C",
    "#1E3A8A",
    "#BE185D",
    "#B45309",
    "#475569",
] as const

/** "U19", "u-17": an age group says nothing about which club it is. */
const AGE_GROUP = /^u-?\d+$/i
const STARTS_WITH_DIGIT = /^\p{N}/u
const LETTER_OR_NUMBER = /^[\p{L}\p{N}]/u

/**
 * A word split into what a reader sees as single characters. Malayalam joins a
 * consonant and its vowel sign into one, and an emoji can be several code
 * points: splitting either in half draws a broken glyph. Intl.Segmenter knows
 * where a character ends; Array.from (whole code points) is the fallback for a
 * browser without it.
 */
const graphemes = (word: string): string[] => {
    if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
        const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" })
        return Array.from(segmenter.segment(word), (part) => part.segment)
    }
    return Array.from(word)
}

/** The first character of a word that is a letter or a number, whole. */
const firstLetter = (word: string): string =>
    graphemes(word).find((part) => LETTER_OR_NUMBER.test(part)) ?? ""

/**
 * Up to three initials, upper case: the first letter of each word, leaving out
 * words that start with a digit and age groups. One word gives its first two
 * letters. "Kozhikode Football Academy" → "KFA", "Calicut FC U19" → "CF",
 * "Malappuram" → "MA", "" → "".
 */
export function crestInitials(name: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) return ""

    // A word with no letter in it (an emoji, a dash) has no initial to give.
    const lettered = words.filter((word) => firstLetter(word) !== "")
    const kept = lettered.filter((word) => !STARTS_WITH_DIGIT.test(word) && !AGE_GROUP.test(word))
    // "1860 U19" has nothing left: the first word's own characters beat a blank
    // shield.
    const source = kept.length > 0 ? kept : lettered.slice(0, 1)
    if (source.length === 0) return ""

    if (source.length === 1) {
        const letters = graphemes(source[0]).filter((part) => LETTER_OR_NUMBER.test(part))
        return letters.slice(0, 2).join("").toUpperCase()
    }
    return source
        .map(firstLetter)
        .filter(Boolean)
        .slice(0, 3)
        .join("")
        .toUpperCase()
}

/**
 * An opponent's name as two typings of it are compared: trimmed, lower case,
 * inner spaces collapsed. The backend's opponent key (`rules.opponent_key`) is
 * trimmed and lower case; collapsing the spaces too only makes "Calicut  FC"
 * and "Calicut FC" the same colour, which they should be.
 */
export const crestKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, " ")

/** FNV-1a, 32 bit: small, fast and stable, which is all a colour pick needs. */
const fnv1a = (text: string): number => {
    let hash = 0x811c9dc5
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index)
        hash = Math.imul(hash, 0x01000193)
    }
    return hash >>> 0
}

/**
 * The crest's fill. The player's side is the brand green; an opponent gets one
 * of eight colours by its name, so the same opponent is the same colour in
 * every match and on every screen.
 */
export function crestColour(name: string, side: CrestSide): string {
    if (side === "mine") return MINE_CREST_COLOUR
    return OPPONENT_CREST_COLOURS[fnv1a(crestKey(name)) % OPPONENT_CREST_COLOURS.length]
}
