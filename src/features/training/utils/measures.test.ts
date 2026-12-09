/**
 * How each measure is logged. What this pins: the timer and columns of the
 * measures this build knows, and that a measure key it does NOT know (data
 * added on the server) is never refused: it gets plain inputs from its catalog
 * fields and no timer.
 */

import { describe, expect, it } from "vitest"

import type { Measure } from "../types"
import { countdownSeconds, KNOWN_MEASURES, measureSpec } from "./measures"

const catalogMeasure = (fields: string[], optional: string[] = []): Measure => {
    const field = (key: string) => ({ key, label: key, unit: "", decimals: 0, min: null, max: null })
    return {
        key: "brand_new",
        label: "Brand new",
        fields: fields.map(field),
        optional_fields: optional.map(field),
        targets: [],
        primary: "",
        pb_metrics: [],
    }
}

describe("measureSpec", () => {
    it("knows the ten measures", () => {
        expect([...KNOWN_MEASURES].sort()).toEqual(
            [
                "count",
                "count_in_time",
                "distance",
                "distance_time",
                "made_attempts",
                "reps",
                "rounds",
                "time",
                "time_to_complete",
                "weight_reps",
            ].sort()
        )
    })

    it("timers: countdown, stopwatch or none", () => {
        expect(measureSpec("time")).toMatchObject({ timer: "countdown", timerField: "seconds", askAfter: null })
        expect(measureSpec("count_in_time")).toMatchObject({ timer: "countdown", askAfter: "count" })
        expect(measureSpec("rounds")).toMatchObject({ timer: "countdown", askAfter: "rounds", required: ["rounds"] })
        expect(measureSpec("time_to_complete").timer).toBe("stopwatch")
        expect(measureSpec("distance_time").timer).toBe("stopwatch")
        expect(measureSpec("reps").timer).toBeNull()
        expect(measureSpec("made_attempts").timer).toBeNull()
    })

    it("columns, left to right", () => {
        expect(measureSpec("weight_reps").columns).toEqual(["weight_kg", "reps"])
        expect(measureSpec("distance_time").columns).toEqual(["distance_m", "seconds"])
        expect(measureSpec("made_attempts").columns).toEqual(["made", "attempts"])
        expect(measureSpec("rounds").columns).toEqual(["rounds", "seconds"])
    })

    it("an unknown measure gets its catalog fields as plain inputs, no timer", () => {
        const spec = measureSpec("brand_new", catalogMeasure(["reps", "not_a_set_field"], ["seconds"]))
        expect(spec).toEqual({
            timer: null,
            timerField: null,
            askAfter: null,
            columns: ["reps", "seconds"],
            required: ["reps"],
        })
    })

    it("an unknown measure without a catalog row has no columns but does not throw", () => {
        expect(measureSpec("brand_new")).toEqual({
            timer: null,
            timerField: null,
            askAfter: null,
            columns: [],
            required: [],
        })
        expect(measureSpec("brand_new", null).columns).toEqual([])
    })
})

describe("countdownSeconds", () => {
    it("the target's seconds for a countdown, else null", () => {
        expect(countdownSeconds(measureSpec("time"), { seconds: 30 })).toBe(30)
        expect(countdownSeconds(measureSpec("time"), { seconds: 0 })).toBeNull()
        expect(countdownSeconds(measureSpec("time"), { seconds: null })).toBeNull()
        expect(countdownSeconds(measureSpec("time"), null)).toBeNull()
        expect(countdownSeconds(measureSpec("time_to_complete"), { seconds: 30 })).toBeNull()
    })
})
