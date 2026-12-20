/**
 * The diary's dates and words: the day before the month, the month as a word,
 * and one of anything in the singular.
 */

import dayjs from "dayjs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
    formatKickoff,
    formatMatchDate,
    formatMatchDay,
    formatMatchDayLong,
    formatMatchDayShort,
    hasKickedOff,
    matchCountdown,
} from "./matchDates"
import {
    countOf,
    formatOvers,
    loggedStat,
    matchTitle,
    scoreResultLabel,
    statDetail,
    statNameFor,
    statPhrase,
} from "./matchDiaryMeta"
import { logged, makeEntry } from "./testing"

beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0))
})
afterEach(() => vi.useRealTimers())

describe("a day", () => {
    it("is never written the American way, and says its year only when it isn't this one", () => {
        expect(formatMatchDay("2026-12-19")).toBe("Sat 19 Dec")
        expect(formatMatchDay("2025-12-20")).toBe("Sat 20 Dec 2025")
        expect(formatMatchDayShort("2026-12-19")).toBe("19 Dec")
        expect(formatMatchDayLong("2026-12-19")).toBe("19 December 2026")
        expect(formatMatchDate("2026-12-19")).toBe("19 Dec 2026")
    })

    it("is blank rather than 'Invalid Date'", () => {
        for (const format of [formatMatchDay, formatMatchDayLong, formatMatchDate]) {
            expect(format("")).toBe("")
        }
    })
})

describe("a kick-off", () => {
    it("is on a 12-hour clock", () => {
        expect(formatKickoff("16:30:00")).toBe("4:30 PM")
        expect(formatKickoff("00:05")).toBe("12:05 AM")
        expect(formatKickoff("12:00:00")).toBe("12:00 PM")
        expect(formatKickoff(null)).toBe("")
    })

    it("counts down in days", () => {
        const now = dayjs("2026-12-20T12:00")
        expect(matchCountdown("2026-12-20", "16:30:00", now)).toBe("Today 4:30 PM")
        expect(matchCountdown("2026-12-21", null, now)).toBe("Tomorrow")
        expect(matchCountdown("2026-12-23", "16:30:00", now)).toBe("in 3 days")
        expect(matchCountdown("2026-12-19", null, now)).toBe("")
    })

    it("has happened from its own minute, or from the day when there is no time", () => {
        const now = dayjs("2026-12-20T12:00")
        expect(hasKickedOff("2026-12-20", "12:00:00", now)).toBe(true)
        expect(hasKickedOff("2026-12-20", "12:01:00", now)).toBe(false)
        expect(hasKickedOff("2026-12-20", null, now)).toBe(true)
        expect(hasKickedOff("2026-12-21", null, now)).toBe(false)
    })
})

describe("a count and its word", () => {
    it("is singular at exactly one", () => {
        expect(countOf(1, "match", "matches")).toBe("1 match")
        expect(countOf(0, "match", "matches")).toBe("0 matches")
        expect(countOf(2, "match", "matches")).toBe("2 matches")
    })

    it("uses the catalog's own singular, and guesses only without one", () => {
        expect(statPhrase(logged("Shots on target", 1))).toBe("1 Shot on target")
        expect(statPhrase(logged("Goals", 2))).toBe("2 Goals")
        expect(statNameFor({ name: "Catches", name_singular: "Catch" }, 1)).toBe("Catch")
        expect(statNameFor({ name: "Clean sheets", name_singular: "" }, 1)).toBe("Clean sheet")
        expect(statPhrase(logged("Distance covered", 10.5))).toBe("10.5km")
    })
})

describe("the words for a match", () => {
    it("names who played, as far as it knows", () => {
        expect(matchTitle({ team_display: "Kochi", opponent_name: "Kannur" })).toBe("Kochi vs Kannur")
        expect(matchTitle({ team_display: "", opponent_name: "Kannur" })).toBe("vs Kannur")
        expect(matchTitle({ team_display: "Kochi", opponent_name: " " })).toBe("Kochi")
        expect(matchTitle({ team_display: "", opponent_name: "" })).toBe("Match")
    })

    it("says when a shootout decided it", () => {
        expect(scoreResultLabel("win", false)).toBe("Win")
        expect(scoreResultLabel("win", true)).toBe("Won on pens")
        expect(scoreResultLabel("loss", true)).toBe("Lost on pens")
        expect(scoreResultLabel("na", false)).toBe("")
    })

    it("reads a stat by name, and an absent one as 0", () => {
        const entry = makeEntry({ stats: [logged("Goals", 2)] })
        expect(loggedStat(entry, "goals")).toBe(2)
        expect(loggedStat(entry, "assists")).toBe(0)
    })

    it("turns balls bowled back into overs", () => {
        expect(formatOvers(27)).toBe("4.3")
        expect(statDetail(logged("Balls bowled", 24))).toEqual({ value: "4", unit: "", label: "Overs" })
    })
})
