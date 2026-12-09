/**
 * The share card's words, without drawing it (the route test draws every
 * design). Which design is drawn is the API's call: an unknown or unpaid one
 * is classic. The big numbers are duration, the highlight, then sets, or
 * sets and exercises when there is no highlight.
 */

import { describe, expect, it } from "vitest"

import type { SessionCardData } from "../types"
import { cardDate, cardHighlight, cardNumbers, cardUnits, resolveDesign, SESSION_CARD_SIZES } from "./SessionCard"

const KG = { units_weight: "kg", units_distance: "metric" } as const

const card = (overrides: Partial<SessionCardData> = {}): SessionCardData =>
    ({
        id: "s1",
        name: "Ball mastery",
        local_date: "2026-12-06",
        duration_seconds: 2520,
        stats: { exercises: 3, sets: 9, reps: 0, count: 320, made: 0, attempts: 0, distance_m: 0, volume_kg: 0, work_seconds: 0, highlight: { kind: "touches", value: 320 } },
        exercises_count: 3,
        sets: 9,
        new_pbs: [],
        streak_weeks: 0,
        week: { sessions: 1, goal: 3 },
        user: { name: "A", username: "a", photo_url: null },
        units: { weight: "kg", distance: "metric" },
        designs: { allowed: ["classic"], all: [] },
        ...overrides,
    }) as SessionCardData

describe("resolveDesign", () => {
    it("draws what the API allows", () => {
        expect(resolveDesign("bold", ["classic", "bold"])).toBe("bold")
    })

    it("draws classic for a Pro design that isn't allowed", () => {
        expect(resolveDesign("pitch", ["classic"])).toBe("classic")
    })

    it("draws classic for an unknown word, nothing at all, or an empty list", () => {
        expect(resolveDesign("neon", ["neon"])).toBe("classic")
        expect(resolveDesign(null, ["classic", "bold"])).toBe("classic")
        expect(resolveDesign("minimal", [])).toBe("classic")
    })
})

describe("sizes", () => {
    it("is 1080×1350 for a post and 1080×1920 for a story", () => {
        expect(SESSION_CARD_SIZES.post).toEqual({ width: 1080, height: 1350 })
        expect(SESSION_CARD_SIZES.story).toEqual({ width: 1080, height: 1920 })
    })
})

describe("cardDate", () => {
    it("is the weekday and the date", () => {
        expect(cardDate("2026-12-06")).toBe("Sun 6 Dec 2026")
    })

    it("passes junk through rather than throwing", () => {
        expect(cardDate("someday")).toBe("someday")
    })
})

describe("cardUnits", () => {
    it("reads the payload's units, defaulting to kg and metric", () => {
        expect(cardUnits(card({ units: { weight: "lb", distance: "imperial" } }))).toEqual({ units_weight: "lb", units_distance: "imperial" })
        expect(cardUnits(card({ units: { weight: "stone", distance: "?" } }))).toEqual(KG)
    })
})

describe("cardHighlight", () => {
    it.each([
        [{ kind: "touches", value: 1320 }, { value: "1,320", label: "touches" }],
        [{ kind: "touches", value: 1 }, { value: "1", label: "touch" }],
        [{ kind: "reps_touches", value: 80 }, { value: "80", label: "reps & touches" }],
        [{ kind: "on_target", value: 7, of: 10 }, { value: "7/10", label: "on target" }],
        [{ kind: "reps", value: 150 }, { value: "150", label: "reps" }],
    ])("%j", (highlight, expected) => {
        expect(cardHighlight(highlight as never, KG)).toEqual(expected)
    })

    it("shows distance and volume in the player's units", () => {
        expect(cardHighlight({ kind: "distance", value: 2400 } as never, KG)?.label).toBe("distance")
        const lb = cardHighlight({ kind: "volume", value: 100 } as never, { units_weight: "lb", units_distance: "metric" })
        expect(lb?.value).toMatch(/lb/)
    })

    it("is null without a highlight", () => {
        expect(cardHighlight(null, KG)).toBeNull()
    })
})

describe("cardNumbers", () => {
    it("is duration, the highlight, then sets", () => {
        expect(cardNumbers(card())).toEqual([
            { value: "42 min", label: "Time" },
            { value: "320", label: "touches" },
            { value: "9", label: "sets" },
        ])
    })

    it("is duration, sets and exercises without a highlight", () => {
        const numbers = cardNumbers(card({ stats: { ...card().stats, highlight: null }, sets: 1, exercises_count: 1 }))
        expect(numbers).toEqual([
            { value: "42 min", label: "Time" },
            { value: "1", label: "set" },
            { value: "1", label: "exercise" },
        ])
    })
})
