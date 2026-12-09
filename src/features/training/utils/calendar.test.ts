/**
 * The history calendar's month arithmetic: Monday-first weeks, month moves
 * across a year, and the words for a day ("2 sessions · 1 match").
 */

import { describe, expect, it } from "vitest"

import { dayLabel, daysInMonth, monthGrid, monthOf, monthTotals, shiftMonth } from "./calendar"

describe("months", () => {
    it("takes the month of a day", () => {
        expect(monthOf("2026-12-06")).toBe("2026-12")
    })

    it.each([
        ["2026-12", 1, "2027-01"],
        ["2026-01", -1, "2025-12"],
        ["2026-03", -14, "2025-01"],
        ["2026-06", 0, "2026-06"],
    ])("moves %s by %i to %s", (month, delta, expected) => {
        expect(shiftMonth(month, delta)).toBe(expected)
    })

    it("knows February in a leap year", () => {
        expect(daysInMonth("2028-02")).toBe(29)
        expect(daysInMonth("2026-02")).toBe(28)
        expect(daysInMonth("2026-12")).toBe(31)
    })
})

describe("monthGrid", () => {
    it("starts on Monday: December 2026 begins on a Tuesday", () => {
        const weeks = monthGrid("2026-12")
        expect(weeks[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"])
    })

    it("is whole weeks with every day once", () => {
        const weeks = monthGrid("2026-12")
        expect(weeks.every((week) => week.length === 7)).toBe(true)
        const days = weeks.flat().filter(Boolean)
        expect(days).toHaveLength(31)
        expect(days[30]).toBe("2026-12-31")
    })

    it("puts a Sunday last: February 2026 begins on a Sunday", () => {
        expect(monthGrid("2026-02")[0][6]).toBe("2026-02-01")
        expect(monthGrid("2026-02")[0].slice(0, 6).every((cell) => cell === null)).toBe(true)
    })
})

describe("words for a day", () => {
    it("names only what is there", () => {
        expect(dayLabel({ training: 2, matches: 1 })).toBe("2 sessions · 1 match")
        expect(dayLabel({ training: 1, matches: 0 })).toBe("1 session")
        expect(dayLabel({ training: 0, matches: 2 })).toBe("2 matches")
        expect(dayLabel({ training: 0, matches: 0 })).toBe("")
    })

    it("adds up a month", () => {
        expect(
            monthTotals([
                { date: "2026-12-01", training: 2, matches: 0 },
                { date: "2026-12-03", training: 1, matches: 1 },
            ])
        ).toEqual({ sessions: 3, matches: 1 })
        expect(monthTotals([])).toEqual({ sessions: 0, matches: 0 })
    })
})
