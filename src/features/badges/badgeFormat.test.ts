/**
 * The words every badge surface prints: the progress line (units, thousands
 * separators, "All tiers earned"), the ladder ("Earned 12 Mar 2026" or "8
 * sessions to go"), the tier counts, the closest next tier (the highest
 * progress still below 1), and the edit toast's title.
 */

import { describe, expect, it } from "vitest"

import {
    badgeToastTitle,
    closestNext,
    formatEarnedDate,
    ladder,
    nextLine,
    progressLine,
    tierCounts,
    tierCountsLine,
    tierWord,
} from "./badgeFormat"
import type { BadgeView } from "./types"

const badge = (overrides: Partial<BadgeView> = {}): BadgeView => ({
    key: "committed",
    name: "Committed",
    description: "",
    icon: "mdi:calendar-check",
    area: "training",
    unit: "sessions",
    unit_singular: "session",
    tiers: [
        { tier: "bronze", threshold: 10, earned_at: "2026-03-12T10:00:00" },
        { tier: "silver", threshold: 50, earned_at: null },
        { tier: "gold", threshold: 200, earned_at: null },
    ],
    tier: "bronze",
    earned_at: "2026-03-12T10:00:00",
    value: 42,
    next: { tier: "silver", threshold: 50 },
    progress: 0.84,
    new: false,
    ...overrides,
})

describe("progressLine", () => {
    it("reads the value against the next tier, with the unit", () => {
        expect(progressLine(badge())).toBe("42 / 50 sessions")
    })

    it("separates thousands", () => {
        expect(progressLine(badge({ value: 1250, next: { tier: "gold", threshold: 10000 }, unit: "minutes", unit_singular: "minute" }))).toBe(
            "1,250 / 10,000 minutes",
        )
    })

    it("speaks of one", () => {
        expect(progressLine(badge({ value: 0, next: { tier: "bronze", threshold: 1 }, tier: null }))).toBe("0 / 1 session")
    })

    it("says so when every tier is earned", () => {
        expect(progressLine(badge({ tier: "gold", next: null, progress: 1 }))).toBe("All tiers earned")
    })
})

describe("the ladder", () => {
    it("earned tiers carry their date, the rest how far to go", () => {
        expect(ladder(badge()).map((step) => [step.tier, step.target, step.status])).toEqual([
            ["bronze", "10 sessions", "Earned 12 Mar 2026"],
            ["silver", "50 sessions", "8 sessions to go"],
            ["gold", "200 sessions", "158 sessions to go"],
        ])
    })

    it("one to go is singular", () => {
        expect(ladder(badge({ value: 49 }))[1].status).toBe("1 session to go")
    })

    it("an unreadable date still says earned", () => {
        expect(formatEarnedDate("nope")).toBe("")
        const steps = ladder(badge({ tiers: [{ tier: "bronze", threshold: 10, earned_at: "nope" }] }))
        expect(steps[0].status).toBe("Earned")
    })
})

describe("tier counts", () => {
    it("counts each tier, gold first, and ignores what it doesn't know", () => {
        const counts = tierCounts([
            { tier: "gold" },
            { tier: "gold" },
            { tier: "silver" },
            { tier: "bronze" },
            { tier: null },
            { tier: "platinum" },
        ])
        expect(counts).toEqual({ gold: 2, silver: 1, bronze: 1 })
        expect(tierCountsLine(counts)).toBe("2 Gold · 1 Silver · 1 Bronze")
    })

    it("the tier word, or not earned", () => {
        expect(tierWord("silver")).toBe("Silver")
        expect(tierWord(null)).toBe("Not earned yet")
    })
})

describe("the closest next tier", () => {
    it("is the highest progress still below 1", () => {
        const a = badge({ key: "a", progress: 0.4 })
        const b = badge({ key: "b", progress: 0.9 })
        const done = badge({ key: "done", progress: 1, next: null, tier: "gold" })
        const full = badge({ key: "full", progress: 1, next: { tier: "silver", threshold: 50 } })
        expect(closestNext([a, done, b, full])?.key).toBe("b")
    })

    it("keeps the page's order on a tie, and is null when nothing is left", () => {
        expect(closestNext([badge({ key: "x", progress: 0.5 }), badge({ key: "y", progress: 0.5 })])?.key).toBe("x")
        expect(closestNext([badge({ next: null, progress: 1, tier: "gold" })])).toBeNull()
    })

    it("reads as the next tier with the value", () => {
        expect(nextLine(badge())).toBe("Next: Committed · Silver, 42 / 50 sessions")
    })
})

describe("the edit toast", () => {
    it("names one badge, and counts the rest", () => {
        expect(badgeToastTitle([{ name: "Committed", tier: "silver" }])).toBe("Badge earned: Committed · Silver")
        expect(
            badgeToastTitle([
                { name: "Committed", tier: "silver" },
                { name: "Hours trained", tier: "bronze" },
                { name: "New bests", tier: "gold" },
            ]),
        ).toBe("Badge earned: Committed · Silver +2 more")
    })
})
