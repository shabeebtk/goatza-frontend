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
    Measure,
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
    /**
     * Ticked by leaving a field with a value in it, not by ✓ (see
     * `autoTickSet`). Optional so a session persisted before it still parses.
     */
    autoTicked?: boolean
    /** The fields that auto-tick filled from the target / last time. */
    autoFilled?: SetField[]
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

// ── Better than last time ─────────────────────────────────────
//
// The live row's small trophy. It follows the catalog's PB metrics, the same
// rules the server uses for "new best": each metric names its field, its
// direction ("max", or "min" for a time to beat) and the bucket that keeps
// bests apart (count in 30 s is never compared with count in 60 s; the
// fastest 20 m never with the fastest 40 m). It is a hint, not a PB: the
// server's answer still decides the done screen's "New bests".

type RecordMetric = { field: string; best: string; bucket_field: string | null }

/** Without a direction from the catalog only these are guessed, and as more-is-better. */
const MORE_IS_BETTER: readonly SetField[] = ["reps", "count", "weight_kg", "distance_m"]

/** The server's computed "best set" value: weight × reps. */
const VOLUME_FIELD = "volume_kg"

/** Values arrive rounded to 2 decimals; anything smaller is float noise, not a gain. */
const RECORD_EPSILON = 1e-6

const isSetFieldKey = (key: string): key is SetField => (SET_FIELDS as readonly string[]).includes(key)

const metricValue = (field: string, values: Partial<SetValues>): number | null => {
    if (field === VOLUME_FIELD) {
        const { weight_kg: weight, reps } = values
        return typeof weight === "number" && typeof reps === "number" ? weight * reps : null
    }
    if (!isSetFieldKey(field)) return null
    const value = values[field]
    return typeof value === "number" && Number.isFinite(value) ? value : null
}

/** The server's bucket: whole seconds rounded half up, else the integer; 0 when absent. */
const bucketOf = (field: string | null, values: Partial<SetValues>): number => {
    if (!field || !isSetFieldKey(field)) return 0
    const raw = values[field]
    if (typeof raw !== "number" || !Number.isFinite(raw)) return 0
    return field === "seconds" ? Math.round(raw) : Math.trunc(raw)
}

/**
 * The field whose box gets the "Better than last time" trophy, or null.
 *
 * Null when there is no previous set, a value is missing, or nothing beats
 * last time (equal is not better). A metric with "max" is better higher, with
 * "min" lower (and above 0). When the catalog gives no metrics for the measure
 * (not loaded, an unknown key) only reps / count / weight / distance are
 * compared, as higher-is-better, and nothing else. Weight × reps beating last
 * time on volume alone marks the reps box (the weight didn't go up, so the
 * reps did).
 */
export const recordFieldVsPrevious = (
    measure: string,
    catalogMeasure: Pick<Measure, "pb_metrics"> | null | undefined,
    values: Partial<SetValues>,
    previous: Partial<SetValues> | null | undefined
): SetField | null => {
    if (!previous) return null
    const columns = measureSpec(measure, catalogMeasure as Measure | null | undefined).columns
    const fromCatalog: RecordMetric[] = catalogMeasure?.pb_metrics ?? []
    const metrics: RecordMetric[] = fromCatalog.length
        ? fromCatalog
        : MORE_IS_BETTER.filter((field) => columns.includes(field)).map((field) => ({ field, best: "max", bucket_field: null }))

    for (const metric of metrics) {
        const direction =
            metric.best === "max" || metric.best === "min"
                ? metric.best
                : isSetFieldKey(metric.field) && MORE_IS_BETTER.includes(metric.field)
                  ? "max"
                  : null
        if (!direction) continue
        if (bucketOf(metric.bucket_field, values) !== bucketOf(metric.bucket_field, previous)) continue
        const now = metricValue(metric.field, values)
        const then = metricValue(metric.field, previous)
        if (now == null || then == null) continue
        const better = direction === "min" ? now > 0 && then - now > RECORD_EPSILON : now - then > RECORD_EPSILON
        if (!better) continue
        if (isSetFieldKey(metric.field)) return metric.field
        return columns.includes("reps") ? "reps" : (columns[columns.length - 1] ?? null)
    }
    return null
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

// ── Auto-tick: typed but not ticked ───────────────────────────
//
// Only ticked sets are saved, and a player who typed their counts and forgot
// the ✓ lost them. So leaving a field with a value in it ticks the set. It is
// a QUIET tick: no rest timer (only ✓ starts one — the player may still be
// typing the next field), and clearing every value the player typed undoes it.

/**
 * The set ticked because the player left a field with a value in it, or null
 * when it should stay as it is: already done, nothing typed, or a required
 * field with no value, target or last time to fill it from (the finish dialog
 * still counts that one as not ticked).
 */
export const autoTickSet = (
    exercise: LiveExercise,
    set: LiveSet,
    previous: Partial<SetValues> | null,
    required: SetField[] = measureSpec(exercise.measure).required
): LiveSet | null => {
    if (set.done) return null
    const typed = SET_FIELDS.some((field) => set.values[field] != null)
    if (!typed) return null
    const filled = fillForTick(exercise, set, previous, required)
    if ("missing" in filled) return null
    const autoFilled = SET_FIELDS.filter((field) => set.values[field] == null && filled.values[field] != null)
    return { ...set, values: filled.values, done: true, autoTicked: true, autoFilled }
}

/**
 * An edit to a set's values. On an AUTO-ticked set, clearing every value the
 * player typed un-ticks it and takes back what the tick filled in; typing into
 * a filled field makes that field the player's own. A set ticked with ✓ is
 * never un-ticked by an edit.
 */
export const editSetValues = (set: LiveSet, partial: Partial<SetValues>): LiveSet => {
    const values = { ...set.values, ...partial }
    if (!set.autoTicked) return { ...set, values }

    const edited = Object.keys(partial) as SetField[]
    const autoFilled = (set.autoFilled ?? []).filter((field) => !edited.includes(field))
    const typedLeft = SET_FIELDS.some((field) => values[field] != null && !autoFilled.includes(field))
    if (typedLeft) return { ...set, values, autoFilled }

    const cleared = { ...values }
    for (const field of autoFilled) cleared[field] = null
    return { ...set, values: cleared, done: false, autoTicked: false, autoFilled: [] }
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
    /**
     * The start the finish step settled on (the player may move it); it sets
     * started_at and local_date. Absent: the session's own Start tap.
     */
    startedAt?: number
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
 * `finishedAt` is the end (the finish step's, edited or not); `meta.startedAt`
 * the start, with local_date read from it in `meta.timeZone`.
 */
export const buildSessionPayload = (session: LiveSession, finishedAt: number, meta: PayloadMeta): SessionPayload => {
    const startedAt = meta.startedAt ?? session.startedAt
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
        started_at: new Date(startedAt).toISOString(),
        ended_at: new Date(finishedAt).toISOString(),
        duration_seconds: Math.max(0, Math.round(meta.durationSeconds)),
        local_date: localDateIn(meta.timeZone, startedAt),
        timezone: meta.timeZone,
        exercises,
    }
    if (meta.feel != null) payload.feel = meta.feel
    if (meta.notes?.trim()) payload.notes = meta.notes.trim()
    if (session.programDayId) payload.program_day_id = session.programDayId
    return payload
}
