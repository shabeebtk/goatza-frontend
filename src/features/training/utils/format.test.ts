/**
 * Training words and numbers. What this pins: durations and clocks (incl. the
 * stopwatch's hundredths), one logged set per measure in the player's units,
 * planned targets, bests and a session's headline, and the day / month words.
 * Pure: no clock except where `formatDay` falls back to this year.
 * (formatWeekdayDay, formatTimeIn and formatMonthShort are covered elsewhere.)
 */

import { afterEach, describe, expect, it, vi } from "vitest"

import type { Units } from "../types"
import {
    countOf,
    formatClock,
    formatDay,
    formatDuration,
    formatHighlight,
    formatMonth,
    formatPB,
    formatPbValue,
    formatRelativeDay,
    formatSetValues,
    formatTarget,
    plural,
} from "./format"

const IMPERIAL: Units = { units_weight: "lb", units_distance: "imperial" }

describe("plural / countOf", () => {
    it("one vs many, with thousands separators", () => {
        expect(plural(1, "rep")).toBe("rep")
        expect(plural(0, "rep")).toBe("reps")
        expect(plural(2, "touch", "touches")).toBe("touches")
        expect(countOf(1, "rep")).toBe("1 rep")
        expect(countOf(1200, "rep")).toBe("1,200 reps")
    })
})

describe("formatDuration", () => {
    it("seconds, minutes, then hours with padded minutes", () => {
        expect(formatDuration(45)).toBe("45 s")
        expect(formatDuration(2520)).toBe("42 min")
        expect(formatDuration(3900)).toBe("1 h 05 min")
        expect(formatDuration(7260)).toBe("2 h 01 min")
    })

    it("rounds, and never goes below zero", () => {
        expect(formatDuration(59.6)).toBe("1 min")
        expect(formatDuration(-5)).toBe("0 s")
        expect(formatDuration(3570)).toBe("1 h 00 min")
    })
})

describe("formatClock", () => {
    it("m:ss and h:mm:ss", () => {
        expect(formatClock(30)).toBe("0:30")
        expect(formatClock(724)).toBe("12:04")
        expect(formatClock(3730)).toBe("1:02:10")
        expect(formatClock(-3)).toBe("0:00")
    })

    it("with hundredths: ss.cc under a minute, m:ss.cc from one", () => {
        expect(formatClock(12.43, { hundredths: true })).toBe("12.43")
        expect(formatClock(3.1, { hundredths: true })).toBe("3.10")
        expect(formatClock(62.43, { hundredths: true })).toBe("1:02.43")
        expect(formatClock(3725.5, { hundredths: true })).toBe("1:02:05.50")
    })
})

describe("formatSetValues", () => {
    it("reps and weight × reps", () => {
        expect(formatSetValues("reps", { reps: 12 })).toBe("12 reps")
        expect(formatSetValues("reps", { reps: 1 })).toBe("1 rep")
        expect(formatSetValues("weight_reps", { weight_kg: 62.5, reps: 8 })).toBe("62.5 kg × 8")
        expect(formatSetValues("weight_reps", { weight_kg: 62.5, reps: 8 }, IMPERIAL)).toBe("137.8 lb × 8")
        expect(formatSetValues("weight_reps", { reps: 8 })).toBe("8 reps")
    })

    it("time, count and count in time", () => {
        expect(formatSetValues("time", { seconds: 30 })).toBe("0:30")
        expect(formatSetValues("count", { count: 1250 })).toBe("1,250")
        expect(formatSetValues("count_in_time", { count: 48, seconds: 30 })).toBe("48 in 30 s")
        expect(formatSetValues("count_in_time", { count: 48 })).toBe("48")
    })

    it("time to complete keeps hundredths", () => {
        expect(formatSetValues("time_to_complete", { seconds: 12.43 })).toBe("12.43 s")
        expect(formatSetValues("time_to_complete", { seconds: 62.43 })).toBe("1:02.43")
        expect(formatSetValues("time_to_complete", { seconds: 90 })).toBe("1:30")
    })

    it("distance and distance in time, in the player's units", () => {
        expect(formatSetValues("distance", { distance_m: 2400 })).toBe("2.4 km")
        expect(formatSetValues("distance", { distance_m: 2400 }, IMPERIAL)).toBe("1.49 mi")
        expect(formatSetValues("distance_time", { distance_m: 20, seconds: 3.12 })).toBe("20 m in 3.12 s")
        expect(formatSetValues("distance_time", { distance_m: 800, seconds: 3.12 }, IMPERIAL)).toBe("875 yd in 3.12 s")
    })

    it("made / attempts and rounds", () => {
        expect(formatSetValues("made_attempts", { made: 7, attempts: 10 })).toBe("7/10")
        expect(formatSetValues("made_attempts", { made: 7 })).toBe("—")
        expect(formatSetValues("rounds", { rounds: 5 })).toBe("5 rounds")
        expect(formatSetValues("rounds", { rounds: 1 })).toBe("1 round")
        expect(formatSetValues("rounds", { rounds: 5, seconds: 180 })).toBe("5 rounds in 3:00")
    })

    it("an empty or non-finite value is a dash", () => {
        expect(formatSetValues("reps", { reps: null })).toBe("—")
        expect(formatSetValues("time", { seconds: Number.NaN })).toBe("—")
        expect(formatSetValues("rounds", { seconds: 60 })).toBe("—")
    })

    it("an unknown measure lists what it has", () => {
        expect(formatSetValues("new_thing", { weight_kg: 40, reps: 8, seconds: 30 })).toBe("40 kg · 8 reps · 30 s")
        expect(formatSetValues("new_thing", { made: 3, attempts: 5, distance_m: 800 }, IMPERIAL)).toBe("3/5 · 875 yd")
        expect(formatSetValues("new_thing", {})).toBe("—")
    })
})

describe("formatTarget", () => {
    it("sets × the measure's target", () => {
        expect(formatTarget("time", { sets: 3, seconds: 30 })).toBe("3 × 30 s")
        expect(formatTarget("time", { sets: 3, seconds: 90 })).toBe("3 × 1:30")
        expect(formatTarget("reps", { sets: 3, reps: 10 })).toBe("3 × 10 reps")
        expect(formatTarget("weight_reps", { sets: 3, reps: 8, weight_kg: 40 })).toBe("3 × 8 · 40 kg")
        expect(formatTarget("weight_reps", { sets: 3, reps: 8, weight_kg: 40 }, IMPERIAL)).toBe("3 × 8 · 88.2 lb")
        expect(formatTarget("made_attempts", { sets: 2, attempts: 10 })).toBe("2 × 10 attempts")
        expect(formatTarget("distance", { sets: 6, distance_m: 20 })).toBe("6 × 20 m")
        expect(formatTarget("count", { sets: 3, count: 50 })).toBe("3 × 50")
        expect(formatTarget("rounds", { sets: 2, seconds: 180 })).toBe("2 × 3:00")
    })

    it("only sets reads as sets; no sets is one", () => {
        expect(formatTarget("reps", { sets: 3 })).toBe("3 sets")
        expect(formatTarget("unknown", { sets: 4, reps: 5 })).toBe("4 sets")
        expect(formatTarget("reps", {})).toBe("1 set")
        expect(formatTarget("time", { seconds: 30 })).toBe("1 × 30 s")
    })
})

describe("bests", () => {
    it("formatPbValue by field", () => {
        expect(formatPbValue({ field: "weight_kg", value: 62.5, metric: "m" })).toBe("62.5 kg")
        expect(formatPbValue({ field: "volume_kg", value: 4200, metric: "m" })).toBe("4,200 kg")
        expect(formatPbValue({ field: "weight_kg", value: 100, metric: "m" }, IMPERIAL)).toBe("220.5 lb")
        expect(formatPbValue({ field: "seconds", value: 12.43, metric: "m" })).toBe("12.43 s")
        expect(formatPbValue({ field: "seconds", value: 62.43, metric: "m" })).toBe("1:02.43")
        expect(formatPbValue({ field: "distance_m", value: 2400, metric: "m" })).toBe("2.4 km")
        expect(formatPbValue({ field: "reps", value: 12, metric: "m" })).toBe("12 reps")
        expect(formatPbValue({ field: "rounds", value: 1, metric: "m" })).toBe("1 round")
        expect(formatPbValue({ field: "count", value: 7, metric: "m" })).toBe("7")
    })

    it("formatPB puts the label first", () => {
        expect(formatPB({ label: "Most reps", field: "reps", value: 12, metric: "max_reps" })).toBe("Most reps · 12 reps")
    })
})

describe("formatHighlight", () => {
    it("each kind in words, null when there is none", () => {
        expect(formatHighlight(null)).toBeNull()
        expect(formatHighlight(undefined)).toBeNull()
        expect(formatHighlight({ kind: "touches", value: 320, of: null })).toBe("320 touches")
        expect(formatHighlight({ kind: "touches", value: 1, of: null })).toBe("1 touch")
        expect(formatHighlight({ kind: "reps_touches", value: 320, of: null })).toBe("320 reps & touches")
        expect(formatHighlight({ kind: "on_target", value: 7, of: 10 })).toBe("7/10 on target")
        expect(formatHighlight({ kind: "on_target", value: 7, of: null })).toBe("7 on target")
        expect(formatHighlight({ kind: "reps", value: 150, of: null })).toBe("150 reps")
        expect(formatHighlight({ kind: "distance", value: 2400, of: null })).toBe("2.4 km")
        expect(formatHighlight({ kind: "volume", value: 4200, of: null })).toBe("4,200 kg")
        expect(formatHighlight({ kind: "volume", value: 4200, of: null }, IMPERIAL)).toBe("9,259.4 lb")
        expect(formatHighlight({ kind: "something_new", value: 1234, of: null })).toBe("1,234")
    })
})

describe("days and months", () => {
    afterEach(() => {
        vi.useRealTimers()
    })

    it("formatDay: the year only when it is not this one", () => {
        expect(formatDay("2026-03-12", "2026-12-06")).toBe("12 Mar")
        expect(formatDay("2025-03-12", "2026-12-06")).toBe("12 Mar 2025")
    })

    it("formatDay without `today` reads this year from the clock", () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-06-01T12:00:00Z"))
        expect(formatDay("2026-01-05")).toBe("5 Jan")
        expect(formatDay("2027-01-05")).toBe("5 Jan 2027")
    })

    it("formatRelativeDay: Today, Yesterday, then the weekday", () => {
        expect(formatRelativeDay("2026-12-06", "2026-12-06")).toBe("Today")
        expect(formatRelativeDay("2026-12-05", "2026-12-06")).toBe("Yesterday")
        expect(formatRelativeDay("2026-12-01", "2026-12-06")).toBe("Tue 1 Dec")
        expect(formatRelativeDay("2025-12-31", "2026-01-01")).toBe("Yesterday")
        expect(formatRelativeDay("2025-12-30", "2026-01-01")).toBe("Tue 30 Dec 2025")
    })

    it("formatMonth", () => {
        expect(formatMonth("2026-03")).toBe("March 2026")
        expect(formatMonth("2026-12")).toBe("December 2026")
    })
})
