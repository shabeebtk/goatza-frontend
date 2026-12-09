/**
 * Routine items as the server takes them back. What this pins: a routine is
 * written whole, so an existing entry is resent with only what is set (an
 * absent target falls back to the exercise default on the server), a new item
 * comes from the exercise's own defaults, and circuit blocks group only runs
 * of neighbours (a group of one is not a circuit).
 */

import { describe, expect, it } from "vitest"

import type { RoutineEntry } from "../types"
import { circuitBlocks, entryToPayload, exerciseToPayload, ROUTINE_ITEMS_MAX } from "./routineItems"

const entry = (overrides: Partial<RoutineEntry> = {}): RoutineEntry => ({
    id: "e-1",
    exercise: {
        id: "ex-1",
        name: "Toe taps",
        measure: "count_in_time",
        per_side: false,
        category_key: "ball",
        thumb_url: null,
        locked: false,
        available: true,
    },
    order: 0,
    group: null,
    sets: 3,
    reps: null,
    seconds: 30,
    count: null,
    distance_m: null,
    attempts: null,
    weight_kg: null,
    rest_seconds: 45,
    notes: "",
    ...overrides,
})

describe("entryToPayload", () => {
    it("sends only the targets that are set, no notes when empty", () => {
        expect(entryToPayload(entry())).toEqual({
            exercise_id: "ex-1",
            group: null,
            sets: 3,
            rest_seconds: 45,
            seconds: 30,
        })
    })

    it("keeps notes, group and a zero target", () => {
        expect(entryToPayload(entry({ notes: "Weak foot", group: 2, weight_kg: 0, reps: 8 }))).toEqual({
            exercise_id: "ex-1",
            group: 2,
            sets: 3,
            rest_seconds: 45,
            notes: "Weak foot",
            reps: 8,
            seconds: 30,
            weight_kg: 0,
        })
    })

    it("resends an exercise that is no longer available, by id", () => {
        const gone = entry({ exercise: { ...entry().exercise, id: "ex-gone", available: false } })
        expect(entryToPayload(gone).exercise_id).toBe("ex-gone")
    })
})

describe("exerciseToPayload", () => {
    it("a new item from the exercise defaults", () => {
        expect(
            exerciseToPayload({
                id: "ex-2",
                defaults: {
                    sets: 4,
                    reps: 10,
                    seconds: null,
                    count: null,
                    distance_m: null,
                    attempts: null,
                    weight_kg: 20,
                    rest_seconds: 90,
                },
            })
        ).toEqual({ exercise_id: "ex-2", sets: 4, rest_seconds: 90, reps: 10, weight_kg: 20 })
    })

    it("no group on a new item", () => {
        const payload = exerciseToPayload({
            id: "ex-2",
            defaults: {
                sets: 3,
                reps: null,
                seconds: 30,
                count: null,
                distance_m: null,
                attempts: null,
                weight_kg: null,
                rest_seconds: 60,
            },
        })
        expect("group" in payload).toBe(false)
        expect(payload).toEqual({ exercise_id: "ex-2", sets: 3, rest_seconds: 60, seconds: 30 })
    })

    it("a routine holds at most 30 items", () => {
        expect(ROUTINE_ITEMS_MAX).toBe(30)
    })
})

describe("circuitBlocks", () => {
    const item = (id: string, group: number | null) => ({ id, group })
    const shape = (blocks: { group: number | null; items: { id: string }[] }[]) =>
        blocks.map((block) => [block.group, block.items.map((i) => i.id).join("")])

    it("a run of neighbours sharing a group is one circuit", () => {
        expect(shape(circuitBlocks([item("a", 1), item("b", 1), item("c", null), item("d", 2), item("e", 2)]))).toEqual([
            [1, "ab"],
            [null, "c"],
            [2, "de"],
        ])
    })

    it("a group of one is not a circuit", () => {
        expect(shape(circuitBlocks([item("a", 1), item("b", null), item("c", 3)]))).toEqual([
            [null, "a"],
            [null, "b"],
            [null, "c"],
        ])
    })

    it("the same group split by another item makes two blocks; null neighbours stay apart", () => {
        expect(shape(circuitBlocks([item("a", 1), item("b", 1), item("c", null), item("d", 1), item("e", 1)]))).toEqual([
            [1, "ab"],
            [null, "c"],
            [1, "de"],
        ])
        expect(shape(circuitBlocks([item("a", null), item("b", null)]))).toEqual([
            [null, "a"],
            [null, "b"],
        ])
        expect(circuitBlocks([])).toEqual([])
    })
})
