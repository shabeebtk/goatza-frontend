/**
 * How each measure is logged on the phone: which timer it gets, which field
 * the timer fills, which field is asked once a countdown ends, and the order
 * of the input columns.
 *
 * Measure keys are data on the server. A key this build doesn't know gets
 * plain inputs (its catalog fields when the catalog is at hand) and no timer:
 * it is never refused here.
 */

import type { Measure, SetField } from "../types"

export type TimerKind = "countdown" | "stopwatch"

export type MeasureSpec = {
    timer: TimerKind | null
    /** The field the timer writes (always seconds today). */
    timerField: SetField | null
    /** Asked once a countdown has run out ("How many?"). */
    askAfter: SetField | null
    /** Input columns, left to right. */
    columns: SetField[]
    /** The columns a ticked set needs. */
    required: SetField[]
}

const SPECS: Record<string, MeasureSpec> = {
    reps: { timer: null, timerField: null, askAfter: null, columns: ["reps"], required: ["reps"] },
    weight_reps: {
        timer: null, timerField: null, askAfter: null,
        columns: ["weight_kg", "reps"], required: ["weight_kg", "reps"],
    },
    time: {
        timer: "countdown", timerField: "seconds", askAfter: null,
        columns: ["seconds"], required: ["seconds"],
    },
    count: { timer: null, timerField: null, askAfter: null, columns: ["count"], required: ["count"] },
    count_in_time: {
        timer: "countdown", timerField: "seconds", askAfter: "count",
        columns: ["seconds", "count"], required: ["seconds", "count"],
    },
    time_to_complete: {
        timer: "stopwatch", timerField: "seconds", askAfter: null,
        columns: ["seconds"], required: ["seconds"],
    },
    distance: {
        timer: null, timerField: null, askAfter: null,
        columns: ["distance_m"], required: ["distance_m"],
    },
    distance_time: {
        timer: "stopwatch", timerField: "seconds", askAfter: null,
        columns: ["distance_m", "seconds"], required: ["distance_m", "seconds"],
    },
    made_attempts: {
        timer: null, timerField: null, askAfter: null,
        columns: ["made", "attempts"], required: ["made", "attempts"],
    },
    rounds: {
        timer: "countdown", timerField: "seconds", askAfter: "rounds",
        columns: ["rounds", "seconds"], required: ["rounds"],
    },
}

export const KNOWN_MEASURES = Object.keys(SPECS)

const isSetField = (key: string): key is SetField =>
    ["reps", "weight_kg", "seconds", "count", "distance_m", "made", "attempts", "rounds"].includes(key)

/** The spec for a measure key; `catalogMeasure` covers a key this build doesn't know. */
export const measureSpec = (key: string, catalogMeasure?: Measure | null): MeasureSpec => {
    const known = SPECS[key]
    if (known) return known
    const fields = (catalogMeasure?.fields ?? []).map((field) => field.key).filter(isSetField)
    const optional = (catalogMeasure?.optional_fields ?? []).map((field) => field.key).filter(isSetField)
    return {
        timer: null,
        timerField: null,
        askAfter: null,
        columns: [...fields, ...optional],
        required: fields,
    }
}

/** The fields a countdown needs to know how long to run. */
export const countdownSeconds = (
    spec: MeasureSpec,
    target: Partial<Record<SetField, number | null>> | null | undefined
): number | null => {
    if (spec.timer !== "countdown") return null
    const seconds = target?.seconds
    return typeof seconds === "number" && seconds > 0 ? seconds : null
}

/** Short column headings for the set table. */
export const COLUMN_LABEL: Record<SetField, string> = {
    reps: "Reps",
    weight_kg: "Weight",
    seconds: "Time",
    count: "Count",
    distance_m: "Distance",
    made: "Made",
    attempts: "Of",
    rounds: "Rounds",
}
