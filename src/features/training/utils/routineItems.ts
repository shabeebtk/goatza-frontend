/**
 * Routine items as the server takes them back. A routine is always written
 * whole (PATCH `items` replaces the list), so adding one exercise resends every
 * other item as it is. An exercise already in the routine stays valid even
 * after it was deleted or unpublished: the server keeps it.
 */

import type { ExerciseItem, RoutineEntry, RoutineItemPayload } from "../types"

const TARGETS = ["reps", "seconds", "count", "distance_m", "attempts", "weight_kg"] as const

export const ROUTINE_ITEMS_MAX = 30

/** Only what is set: an absent target falls back to the exercise's default. */
export const entryToPayload = (entry: RoutineEntry): RoutineItemPayload => {
    const payload: RoutineItemPayload = {
        exercise_id: entry.exercise.id,
        group: entry.group,
        sets: entry.sets,
        rest_seconds: entry.rest_seconds,
    }
    if (entry.notes) payload.notes = entry.notes
    for (const field of TARGETS) {
        const value = entry[field]
        if (value != null) payload[field] = value
    }
    return payload
}

/** A new item from an exercise's own defaults. */
export const exerciseToPayload = (exercise: Pick<ExerciseItem, "id" | "defaults">): RoutineItemPayload => {
    const { defaults } = exercise
    const payload: RoutineItemPayload = {
        exercise_id: exercise.id,
        sets: defaults.sets ?? 3,
        rest_seconds: defaults.rest_seconds ?? 60,
    }
    for (const field of TARGETS) {
        const value = defaults[field]
        if (value != null) payload[field] = value
    }
    return payload
}

/**
 * Items as they are drawn: a run of neighbours sharing a group is one circuit
 * block; everything else is a block of one. A group of one is not a circuit.
 */
export function circuitBlocks<T extends { group: number | null }>(items: T[]): { group: number | null; items: T[] }[] {
    const blocks: { group: number | null; items: T[] }[] = []
    for (const item of items) {
        const last = blocks[blocks.length - 1]
        if (item.group != null && last && last.group === item.group) last.items.push(item)
        else blocks.push({ group: item.group, items: [item] })
    }
    return blocks.map((block) => (block.items.length > 1 ? block : { group: null, items: block.items }))
}
