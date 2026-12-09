/**
 * The live session's rules, pure: no React, no storage, no clock unless one is
 * passed in. liveSession.store.ts wraps them; the tests call them directly.
 *
 * Values are kept in kg, metres and seconds, like the server's. The screen
 * converts on the way in and out, so a units change mid-session is harmless.
 */

import { newSessionToken } from "@/shared/services/places.service"

import type {
    ExerciseItem,
    LoggedSet,
    RoutineDetail,
    SessionExercisePayload,
    SessionPayload,
    SessionSetPayload,
    SetField,
    SetValues,
    TargetField,
} from "../types"
import { emptySetValues, SET_FIELDS, TARGET_FIELDS } from "../types"
import { localDateIn } from "../utils/localDate"
import { measureSpec } from "../utils/measures"

export const LIVE_LIMITS = { exercises: 30, setsPerExercise: 30, sets: 300 } as const

export type Side = "" | "left" | "right"

export type LiveSet = {
    key: string
    side: Side
    values: SetValues
    target: Partial<SetValues> | null
    done: boolean
}

export type LiveExercise = {
    key: string
    exerciseId: string
    name: string
    measure: string
    perSide: boolean
    categoryKey: string
    thumbUrl: string | null
    group: number | null
    restSeconds: number
    notes: string
    sets: LiveSet[]
}

export type LiveRest = { endsAt: number; total: number } | null

export type LiveTimer = {
    setKey: string
    kind: "countdown" | "stopwatch"
    /** When the clock reads 0. A countdown's 3-2-1 lead-in puts it 3 s ahead. */
    startedAt: number
    durationMs: number | null
    pausedAt: number | null
    pausedTotalMs: number
} | null

export type LivePointer = { exerciseKey: string; setKey: string } | null

export type LiveSession = {
    userId: string
    clientId: string
    startedAt: number
    routineId: string | null
    /** The program day this session trains; sent as program_day_id. */
    programDayId: string | null
    name: string
    sportId: string | null
    exercises: LiveExercise[]
    rest: LiveRest
    timer: LiveTimer
    current: LivePointer
}

export const newKey = () => newSessionToken()

// ── Building ──────────────────────────────────────────────────

type Targets = Partial<Record<TargetField, number | null>>

const targetFrom = (source: Targets): Partial<SetValues> | null => {
    const target: Partial<SetValues> = {}
    for (const field of TARGET_FIELDS) {
        const value = source[field]
        if (typeof value === "number") target[field] = value
    }
    return Object.keys(target).length ? target : null
}

const setRows = (count: number, perSide: boolean, target: Partial<SetValues> | null): LiveSet[] => {
    const rows: LiveSet[] = []
    for (let i = 0; i < count; i += 1) {
        const sides: Side[] = perSide ? ["left", "right"] : [""]
        for (const side of sides) {
            rows.push({ key: newKey(), side, values: emptySetValues(), target: target ? { ...target } : null, done: false })
        }
    }
    return rows
}

export const exerciseFromItem = (item: ExerciseItem, restDefault: number): LiveExercise => ({
    key: newKey(),
    exerciseId: item.id,
    name: item.name,
    measure: item.measure,
    perSide: item.per_side,
    categoryKey: item.category.key,
    thumbUrl: item.thumb_url,
    group: null,
    // The player's rest setting; a routine item brings its own instead.
    restSeconds: restDefault,
    notes: "",
    sets: setRows(Math.max(1, Math.min(item.defaults.sets ?? 3, LIVE_LIMITS.setsPerExercise)), item.per_side, targetFrom(item.defaults)),
})

/** A routine's available items; `skipped` counts the ones left out. */
export const exercisesFromRoutine = (detail: RoutineDetail): { exercises: LiveExercise[]; skipped: number } => {
    const available = detail.items.filter((item) => item.exercise.available)
    return {
        skipped: detail.items.length - available.length,
        exercises: available.slice(0, LIVE_LIMITS.exercises).map((item) => ({
            key: newKey(),
            exerciseId: item.exercise.id,
            name: item.exercise.name,
            measure: item.exercise.measure,
            perSide: item.exercise.per_side,
            categoryKey: item.exercise.category_key,
            thumbUrl: item.exercise.thumb_url,
            group: item.group,
            restSeconds: item.rest_seconds,
            notes: item.notes,
            sets: setRows(Math.max(1, Math.min(item.sets, LIVE_LIMITS.setsPerExercise)), item.exercise.per_side, targetFrom(item)),
        })),
    }
}

export const newSession = (
    userId: string,
    exercises: LiveExercise[],
    extra: Partial<Pick<LiveSession, "routineId" | "programDayId" | "name" | "sportId">> = {},
    now = Date.now()
): LiveSession => {
    const session: LiveSession = {
        userId,
        clientId: newSessionToken(),
        startedAt: now,
        routineId: extra.routineId ?? null,
        programDayId: extra.programDayId ?? null,
        name: extra.name ?? "Training session",
        sportId: extra.sportId ?? null,
        exercises,
        rest: null,
        timer: null,
        current: null,
    }
    return { ...session, current: firstOpen(session.exercises) }
}

// ── Counting and limits ───────────────────────────────────────

export const totalSets = (exercises: LiveExercise[]) => exercises.reduce((sum, ex) => sum + ex.sets.length, 0)

/** How many more exercises fit, and the sentence when none do. */
export const exerciseRoom = (exercises: LiveExercise[]) =>
    Math.max(0, LIVE_LIMITS.exercises - exercises.length)

export const LIMIT_MESSAGES = {
    exercises: `You can add up to ${LIVE_LIMITS.exercises} exercises.`,
    setsPerExercise: `You can add up to ${LIVE_LIMITS.setsPerExercise} sets to an exercise.`,
    sets: `You can add up to ${LIVE_LIMITS.sets} sets in a session.`,
} as const

// ── Pointer and flow ──────────────────────────────────────────

const pointer = (exercise: LiveExercise, set: LiveSet): LivePointer => ({ exerciseKey: exercise.key, setKey: set.key })

export const firstOpen = (exercises: LiveExercise[]): LivePointer => {
    for (const exercise of exercises) {
        const set = exercise.sets.find((row) => !row.done)
        if (set) return pointer(exercise, set)
    }
    return null
}

/** The round a set belongs to: a left/right pair is one round. */
export const roundOf = (exercise: LiveExercise, setIndex: number) =>
    exercise.perSide ? Math.floor(setIndex / 2) : setIndex

const openInRound = (exercise: LiveExercise, round: number): LiveSet | undefined =>
    exercise.sets.find((set, index) => !set.done && roundOf(exercise, index) === round)

/** The circuit an exercise is in: every exercise of its group, in order. Null outside one. */
export const circuitOf = (exercises: LiveExercise[], exercise: LiveExercise): LiveExercise[] | null => {
    if (exercise.group == null) return null
    const members = exercises.filter((row) => row.group === exercise.group)
    return members.length > 1 ? members : null
}

/** After the first open set from (exIndex, setIndex), in reading order. */
const nextOpenAfter = (exercises: LiveExercise[], exIndex: number, setIndex: number): LivePointer => {
    for (let e = exIndex; e < exercises.length; e += 1) {
        const exercise = exercises[e]
        const start = e === exIndex ? setIndex + 1 : 0
        for (let s = start; s < exercise.sets.length; s += 1) {
            if (!exercise.sets[s].done) return pointer(exercise, exercise.sets[s])
        }
    }
    return firstOpen(exercises)
}

export type FlowResult = { current: LivePointer; restSeconds: number | null }

/**
 * Where to go after a set was ticked, and whether to rest.
 *
 * - In a circuit: the same round's other side, then the same round's next
 *   exercise in the group, with no rest between. After the round's last
 *   exercise, that item's rest, then the next round from the circuit's top.
 * - Outside: the next open set, with the exercise's rest after each ticked
 *   set, except between the two sides of a per-side pair (one goes straight
 *   into the other) and after the session's last open set.
 */
export const flowAfterTick = (exercises: LiveExercise[], exerciseKey: string, setKey: string): FlowResult => {
    const exIndex = exercises.findIndex((row) => row.key === exerciseKey)
    const exercise = exercises[exIndex]
    if (!exercise) return { current: firstOpen(exercises), restSeconds: null }
    const setIndex = exercise.sets.findIndex((row) => row.key === setKey)
    const round = roundOf(exercise, setIndex)
    const anyOpen = firstOpen(exercises) !== null
    const rest = (seconds: number) => (anyOpen && seconds > 0 ? seconds : null)

    const sameRound = openInRound(exercise, round)
    if (sameRound) return { current: pointer(exercise, sameRound), restSeconds: null }

    const circuit = circuitOf(exercises, exercise)
    if (circuit) {
        const position = circuit.findIndex((row) => row.key === exercise.key)
        for (const member of circuit.slice(position + 1)) {
            const open = openInRound(member, round)
            if (open) return { current: pointer(member, open), restSeconds: null }
        }
        // The round is over: rest, then the next round from the top.
        for (const member of circuit) {
            const open = openInRound(member, round + 1)
            if (open) return { current: pointer(member, open), restSeconds: rest(exercise.restSeconds) }
        }
        const lastInCircuit = exercises.findIndex((row) => row.key === circuit[circuit.length - 1].key)
        const after = nextOpenAfter(exercises, lastInCircuit, Number.MAX_SAFE_INTEGER)
        return { current: after, restSeconds: rest(exercise.restSeconds) }
    }

    return { current: nextOpenAfter(exercises, exIndex, setIndex), restSeconds: rest(exercise.restSeconds) }
}

// ── Previous and filling ──────────────────────────────────────

/** Last time's set for this row: same side, then the same position among that side. */
export const previousFor = (exercise: LiveExercise, set: LiveSet, last: LoggedSet[] | null | undefined) => {
    if (!last?.length) return null
    const sameSide = exercise.sets.filter((row) => row.side === set.side)
    const position = sameSide.findIndex((row) => row.key === set.key)
    const candidates = [...last].filter((row) => (row.side || "") === set.side).sort((a, b) => a.order - b.order)
    const pool = candidates.length ? candidates : [...last].sort((a, b) => a.order - b.order)
    return pool[Math.min(position, pool.length - 1)] ?? null
}

export type ToggleResult = { ok: true } | { ok: false; field: SetField }

/**
 * Ticking a set: empty required fields fill from the target, else from last
 * time. Still empty → refused with the field the screen focuses.
 */
export const fillForTick = (
    exercise: LiveExercise,
    set: LiveSet,
    previous: Partial<SetValues> | null,
    required: SetField[] = measureSpec(exercise.measure).required
): { values: SetValues } | { missing: SetField } => {
    const values = { ...set.values }
    for (const field of required) {
        if (values[field] != null) continue
        const fromTarget = set.target?.[field]
        const fromLast = previous?.[field]
        if (typeof fromTarget === "number") values[field] = fromTarget
        else if (typeof fromLast === "number") values[field] = fromLast
        else return { missing: field }
    }
    return { values }
}

// ── Timers ────────────────────────────────────────────────────

export const LEAD_IN_MS = 3000

/** Time on the clock: negative during a countdown's lead-in. */
export const timerElapsedMs = (timer: NonNullable<LiveTimer>, now = Date.now()) =>
    (timer.pausedAt ?? now) - timer.startedAt - timer.pausedTotalMs

export const timerRemainingMs = (timer: NonNullable<LiveTimer>, now = Date.now()) =>
    timer.durationMs == null ? null : Math.max(0, timer.durationMs - Math.max(0, timerElapsedMs(timer, now)))

export const restRemainingMs = (rest: NonNullable<LiveRest>, now = Date.now()) => Math.max(0, rest.endsAt - now)

// ── The payload ───────────────────────────────────────────────

export type PayloadMeta = {
    name: string
    durationSeconds: number
    timeZone: string
    feel?: number | null
    notes?: string
    source?: "live" | "logged"
}

const setPayload = (exercise: LiveExercise, set: LiveSet, order: number): SessionSetPayload => {
    const payload: SessionSetPayload = { order }
    for (const field of SET_FIELDS) {
        const value = set.values[field]
        if (typeof value === "number") payload[field] = value
    }
    if (exercise.perSide && (set.side === "left" || set.side === "right")) payload.side = set.side
    if (set.target) {
        const target: Partial<Record<TargetField, number>> = {}
        for (const field of TARGET_FIELDS) {
            const value = set.target[field]
            if (typeof value === "number") target[field] = value
        }
        if (Object.keys(target).length) payload.target = target
    }
    return payload
}

/**
 * What the server is sent. Only ticked sets; an exercise with none is dropped.
 * `client_id` is the session's own, so every retry is the same session.
 */
export const buildSessionPayload = (session: LiveSession, finishedAt: number, meta: PayloadMeta): SessionPayload => {
    const exercises: SessionExercisePayload[] = []
    for (const exercise of session.exercises) {
        const done = exercise.sets.filter((set) => set.done)
        if (done.length === 0) continue
        const row: SessionExercisePayload = {
            exercise_id: exercise.exerciseId,
            order: exercises.length,
            group: exercise.group,
            sets: done.map((set, index) => setPayload(exercise, set, index)),
        }
        if (exercise.notes.trim()) row.notes = exercise.notes.trim()
        exercises.push(row)
    }
    const payload: SessionPayload = {
        client_id: session.clientId,
        routine_id: session.routineId,
        name: meta.name.trim() || session.name,
        sport_id: session.sportId,
        source: meta.source ?? "live",
        started_at: new Date(session.startedAt).toISOString(),
        ended_at: new Date(finishedAt).toISOString(),
        duration_seconds: Math.max(0, Math.round(meta.durationSeconds)),
        local_date: localDateIn(meta.timeZone, session.startedAt),
        timezone: meta.timeZone,
        exercises,
    }
    if (meta.feel != null) payload.feel = meta.feel
    if (meta.notes?.trim()) payload.notes = meta.notes.trim()
    if (session.programDayId) payload.program_day_id = session.programDayId
    return payload
}
