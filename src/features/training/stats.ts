/**
 * A session's numbers before the server has seen it: the finish step and the
 * done screen of a session saved on this phone only. Mirrors the server's
 * `compute_stats` (backend session_service.py) so the two agree; the
 * server's stats replace these once it answers.
 *
 * The highlight is the first total above 0 of count, made, reps, distance,
 * volume. Count is "touches" when every count-measure exercise is in
 * ball_mastery, else "reps_touches".
 */

import type { SetValues, Stats } from "./types"

const BALL_MASTERY = "ball_mastery"
const WORK_TIME_MEASURES = new Set(["time", "count_in_time", "rounds"])
const COUNT_MEASURES = new Set(["count", "count_in_time"])

export type StatsExercise = {
    measure: string
    categoryKey: string
    /** Only the sets that are saved (ticked). */
    sets: Partial<SetValues>[]
}

const round2 = (value: number) => Math.round(value * 100) / 100

export function computeLocalStats(exercises: StatsExercise[]): Stats {
    const totals = { reps: 0, count: 0, made: 0, attempts: 0, distance_m: 0 }
    let volume = 0
    let work = 0
    let sets = 0
    let withSets = 0
    const countCategories = new Set<string>()

    for (const exercise of exercises) {
        if (exercise.sets.length === 0) continue
        withSets += 1
        if (COUNT_MEASURES.has(exercise.measure)) countCategories.add(exercise.categoryKey)
        for (const values of exercise.sets) {
            sets += 1
            for (const field of Object.keys(totals) as (keyof typeof totals)[]) {
                const value = values[field]
                if (typeof value === "number") totals[field] += Math.trunc(value)
            }
            if (typeof values.weight_kg === "number" && typeof values.reps === "number") {
                volume += values.weight_kg * values.reps
            }
            if (WORK_TIME_MEASURES.has(exercise.measure) && typeof values.seconds === "number") {
                work += values.seconds
            }
        }
    }

    let highlight: Stats["highlight"] = null
    if (totals.count > 0) {
        const onlyBall = countCategories.size === 1 && countCategories.has(BALL_MASTERY)
        highlight = { kind: onlyBall ? "touches" : "reps_touches", value: totals.count, of: null }
    } else if (totals.made > 0) {
        highlight = { kind: "on_target", value: totals.made, of: totals.attempts }
    } else if (totals.reps > 0) {
        highlight = { kind: "reps", value: totals.reps, of: null }
    } else if (totals.distance_m > 0) {
        highlight = { kind: "distance", value: totals.distance_m, of: null }
    } else if (volume > 0) {
        highlight = { kind: "volume", value: round2(volume), of: null }
    }

    return {
        exercises: withSets,
        sets,
        ...totals,
        volume_kg: round2(volume),
        work_seconds: round2(work),
        highlight,
    }
}
