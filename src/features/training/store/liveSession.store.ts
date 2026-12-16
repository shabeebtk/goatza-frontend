"use client"

/**
 * The session being trained right now, kept on this phone (localStorage,
 * "goatza:training:live") so a reload, a locked screen or a closed tab comes
 * back to it. The rules are pure, in liveSessionLogic.ts.
 *
 * THE OWNER RULE. One phone, two accounts: a session belongs to the user who
 * started it. Someone else signed in on the same phone never sees it: no
 * pill, no resume (`useMyLiveSession`). If they start their own, theirs
 * replaces it. Nothing is sent for a session that isn't the signed-in user's.
 *
 * Storage is user-writable and survives releases, so a blob that doesn't
 * parse, or one written by a newer version, is dropped quietly. Version 2 added
 * `programDayId`; a version-1 session reads it as null (not a program day).
 */

import { z } from "zod"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

import { useAuthStore } from "@/store/auth.store"

import type { ExerciseItem, RoutineDetail, SetField, SetValues } from "../types"
import { emptySetValues, SET_FIELDS } from "../types"
import { measureSpec } from "../utils/measures"
import { programSessionName, type ProgramDayStart } from "../utils/programs"
import {
    LEAD_IN_MS,
    LIMIT_MESSAGES,
    LIVE_LIMITS,
    exerciseFromItem,
    autoTickSet,
    editSetValues,
    exercisesFromRoutine,
    fillForTick,
    firstOpen,
    flowAfterTick,
    newKey,
    newSession,
    timerElapsedMs,
    totalSets,
    type LiveExercise,
    type LiveSession,
    type LiveSet,
    type ToggleResult,
} from "./liveSessionLogic"

export const LIVE_STORAGE_KEY = "goatza:training:live"
const VERSION = 2

// ── What a stored blob must look like ─────────────────────────

const num = z.number().nullable()
const valuesSchema = z.object({
    reps: num, weight_kg: num, seconds: num, count: num,
    distance_m: num, made: num, attempts: num, rounds: num,
})
const storedSchema = z.object({
    userId: z.string().min(1),
    clientId: z.string().min(1),
    startedAt: z.number(),
    routineId: z.string().nullable(),
    // Version 2. Absent from a version-1 blob: that session isn't a program day.
    programDayId: z.string().nullable().optional().transform((value) => value ?? null),
    name: z.string(),
    sportId: z.string().nullable(),
    exercises: z.array(
        z.object({
            key: z.string(),
            exerciseId: z.string(),
            name: z.string(),
            measure: z.string(),
            perSide: z.boolean(),
            categoryKey: z.string(),
            thumbUrl: z.string().nullable(),
            group: z.number().nullable(),
            restSeconds: z.number(),
            notes: z.string(),
            sets: z.array(
                z.object({
                    key: z.string(),
                    side: z.enum(["", "left", "right"]),
                    values: valuesSchema,
                    target: valuesSchema.partial().nullable(),
                    done: z.boolean(),
                    autoTicked: z.boolean().optional(),
                    autoFilled: z.array(z.enum(SET_FIELDS)).optional(),
                })
            ),
        })
    ),
    rest: z.object({ endsAt: z.number(), total: z.number() }).nullable(),
    timer: z
        .object({
            setKey: z.string(),
            kind: z.enum(["countdown", "stopwatch"]),
            startedAt: z.number(),
            durationMs: z.number().nullable(),
            pausedAt: z.number().nullable(),
            pausedTotalMs: z.number(),
        })
        .nullable(),
    current: z.object({ exerciseKey: z.string(), setKey: z.string() }).nullable(),
})

const sessionFromStorage = (persisted: unknown): LiveSession | null => {
    const parsed = storedSchema.safeParse((persisted as { session?: unknown } | undefined)?.session)
    return parsed.success ? (parsed.data as LiveSession) : null
}

// ── The store ─────────────────────────────────────────────────

export type AddResult = { added: number; message: string | null }

type LiveState = {
    session: LiveSession | null

    startFromRoutine: (detail: RoutineDetail, restDefault: number) => { skipped: number } | null
    /** A program day: its routine, plus the day's id (sent as program_day_id) and its name. */
    startFromProgramDay: (
        program: { name: string },
        day: ProgramDayStart,
        detail: RoutineDetail,
        restDefault: number
    ) => { skipped: number } | null
    startEmpty: () => boolean
    startWithExercises: (items: ExerciseItem[], restDefault: number) => boolean

    addExercises: (items: ExerciseItem[], restDefault: number) => AddResult
    removeExercise: (exerciseKey: string) => void
    moveExercise: (exerciseKey: string, delta: -1 | 1) => void
    updateExercise: (exerciseKey: string, patch: Partial<Pick<LiveExercise, "notes" | "restSeconds">>) => void
    addSet: (exerciseKey: string) => string | null
    removeSet: (setKey: string) => void
    updateValues: (setKey: string, partial: Partial<SetValues>) => void
    toggleDone: (setKey: string, context?: { previous?: Partial<SetValues> | null; required?: SetField[] }) => ToggleResult
    /** Tick on leaving a field with a value in it. No rest timer. True when it ticked. */
    autoTick: (setKey: string, context?: { previous?: Partial<SetValues> | null; required?: SetField[] }) => boolean

    startRest: (seconds: number) => void
    adjustRest: (delta: number) => void
    skipRest: () => void

    startTimer: (setKey: string, kind: "countdown" | "stopwatch", durationSeconds: number | null, leadIn?: boolean) => void
    pauseTimer: () => void
    resumeTimer: () => void
    cancelTimer: () => void
    /** Writes the timer's field (`seconds`) and stops it. Returns the value. */
    completeTimer: (seconds?: number) => number | null

    rename: (name: string) => void
    discard: () => void
    clear: () => void
}

const signedInUserId = () => useAuthStore.getState().user?.id ?? null

/** A routine's exercises: the item's rest, the player's default only if it has none. */
const routineExercises = (detail: RoutineDetail, restDefault: number) => {
    const built = exercisesFromRoutine(detail)
    return {
        skipped: built.skipped,
        exercises: built.exercises.map((exercise) =>
            Number.isFinite(exercise.restSeconds) ? exercise : { ...exercise, restSeconds: restDefault }
        ),
    }
}

/** Change the session if there is one; untouched (same reference) otherwise. */
const withSession = (state: LiveState, change: (session: LiveSession) => LiveSession): Partial<LiveState> =>
    state.session ? { session: change(state.session) } : {}

const findSet = (session: LiveSession, setKey: string): { exercise: LiveExercise; set: LiveSet } | null => {
    for (const exercise of session.exercises) {
        const set = exercise.sets.find((row) => row.key === setKey)
        if (set) return { exercise, set }
    }
    return null
}

const mapSets = (session: LiveSession, change: (set: LiveSet, exercise: LiveExercise) => LiveSet): LiveSession => ({
    ...session,
    exercises: session.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((set) => change(set, exercise)),
    })),
})

/** A pointer at something that's gone moves to the first open set. */
const repoint = (session: LiveSession): LiveSession => {
    const { current } = session
    const valid =
        current &&
        session.exercises.some(
            (exercise) =>
                exercise.key === current.exerciseKey &&
                exercise.sets.some((set) => set.key === current.setKey && !set.done)
        )
    return valid ? session : { ...session, current: firstOpen(session.exercises) }
}

export const useLiveSessionStore = create<LiveState>()(
    persist(
        (set, get) => ({
            session: null,

            startFromRoutine: (detail, restDefault) => {
                const userId = signedInUserId()
                if (!userId) return null
                const { exercises, skipped } = routineExercises(detail, restDefault)
                set({
                    session: newSession(userId, exercises, {
                        routineId: detail.id,
                        name: detail.name,
                        // One sport → that one; else the server uses the routine's or their primary.
                        sportId: detail.sport_ids.length === 1 ? detail.sport_ids[0] : null,
                    }),
                })
                return { skipped }
            },

            startFromProgramDay: (program, day, detail, restDefault) => {
                const userId = signedInUserId()
                if (!userId) return null
                const { exercises, skipped } = routineExercises(detail, restDefault)
                set({
                    session: newSession(userId, exercises, {
                        routineId: detail.id,
                        programDayId: day.id,
                        name: programSessionName(program.name, day),
                        sportId: detail.sport_ids.length === 1 ? detail.sport_ids[0] : null,
                    }),
                })
                return { skipped }
            },

            startEmpty: () => {
                const userId = signedInUserId()
                if (!userId) return false
                set({ session: newSession(userId, []) })
                return true
            },

            startWithExercises: (items, restDefault) => {
                const userId = signedInUserId()
                if (!userId) return false
                const exercises = items.slice(0, LIVE_LIMITS.exercises).map((item) => exerciseFromItem(item, restDefault))
                set({
                    session: newSession(userId, exercises, {
                        name: items.length === 1 ? items[0].name : "Training session",
                    }),
                })
                return true
            },

            addExercises: (items, restDefault) => {
                const session = get().session
                if (!session) return { added: 0, message: null }
                let room = LIVE_LIMITS.exercises - session.exercises.length
                let setsLeft = LIVE_LIMITS.sets - totalSets(session.exercises)
                const added: LiveExercise[] = []
                let message: string | null = null
                for (const item of items) {
                    if (room <= 0) {
                        message = LIMIT_MESSAGES.exercises
                        break
                    }
                    const exercise = exerciseFromItem(item, restDefault)
                    if (exercise.sets.length > setsLeft) {
                        if (setsLeft < (exercise.perSide ? 2 : 1)) {
                            message = LIMIT_MESSAGES.sets
                            break
                        }
                        exercise.sets = exercise.sets.slice(0, exercise.perSide ? setsLeft - (setsLeft % 2) : setsLeft)
                    }
                    added.push(exercise)
                    room -= 1
                    setsLeft -= exercise.sets.length
                }
                if (added.length) {
                    set((state) => withSession(state, (s) => repoint({ ...s, exercises: [...s.exercises, ...added] })))
                }
                return { added: added.length, message }
            },

            removeExercise: (exerciseKey) =>
                set((state) =>
                    withSession(state, (s) => {
                        const removed = s.exercises.find((row) => row.key === exerciseKey)
                        const timerGone = removed?.sets.some((row) => row.key === s.timer?.setKey)
                        return repoint({
                            ...s,
                            exercises: s.exercises.filter((row) => row.key !== exerciseKey),
                            timer: timerGone ? null : s.timer,
                        })
                    })
                ),

            moveExercise: (exerciseKey, delta) =>
                set((state) =>
                    withSession(state, (s) => {
                        const index = s.exercises.findIndex((row) => row.key === exerciseKey)
                        const target = index + delta
                        if (index < 0 || target < 0 || target >= s.exercises.length) return s
                        const exercises = [...s.exercises]
                        ;[exercises[index], exercises[target]] = [exercises[target], exercises[index]]
                        return { ...s, exercises }
                    })
                ),

            updateExercise: (exerciseKey, patch) =>
                set((state) =>
                    withSession(state, (s) => ({
                        ...s,
                        exercises: s.exercises.map((row) => (row.key === exerciseKey ? { ...row, ...patch } : row)),
                    }))
                ),

            addSet: (exerciseKey) => {
                const session = get().session
                const exercise = session?.exercises.find((row) => row.key === exerciseKey)
                if (!session || !exercise) return null
                const width = exercise.perSide ? 2 : 1
                if (exercise.sets.length + width > LIVE_LIMITS.setsPerExercise) return LIMIT_MESSAGES.setsPerExercise
                if (totalSets(session.exercises) + width > LIVE_LIMITS.sets) return LIMIT_MESSAGES.sets
                const sides = exercise.perSide ? (["left", "right"] as const) : ([""] as const)
                const added: LiveSet[] = sides.map((side) => {
                    const like = [...exercise.sets].reverse().find((row) => row.side === side) ?? exercise.sets[exercise.sets.length - 1]
                    return {
                        key: newKey(),
                        side,
                        values: like ? { ...like.values } : emptySetValues(),
                        target: like?.target ? { ...like.target } : null,
                        done: false,
                    }
                })
                set((state) =>
                    withSession(state, (s) =>
                        repoint({
                            ...s,
                            exercises: s.exercises.map((row) =>
                                row.key === exerciseKey ? { ...row, sets: [...row.sets, ...added] } : row
                            ),
                        })
                    )
                )
                return null
            },

            removeSet: (setKey) =>
                set((state) =>
                    withSession(state, (s) =>
                        repoint({
                            ...s,
                            exercises: s.exercises.map((row) => ({ ...row, sets: row.sets.filter((x) => x.key !== setKey) })),
                            timer: s.timer?.setKey === setKey ? null : s.timer,
                        })
                    )
                ),

            updateValues: (setKey, partial) =>
                set((state) =>
                    withSession(state, (s) =>
                        // editSetValues: an auto-ticked set whose typed values
                        // are all cleared is un-ticked again.
                        mapSets(s, (row) => (row.key === setKey ? editSetValues(row, partial) : row))
                    )
                ),

            toggleDone: (setKey, context = {}) => {
                const session = get().session
                const found = session && findSet(session, setKey)
                if (!session || !found) return { ok: true }
                const { exercise, set: row } = found

                // ✓ ON AN AUTO-TICKED SET CONFIRMS IT, it does not untick it.
                // iOS Safari does not focus a tapped button, so leaving a field
                // by tapping ✓ blurs first (auto-tick) and THEN clicks; a
                // toggle here would undo the tick the player just asked for.
                // The confirm is a real ✓: it starts the rest timer. A second
                // ✓ unticks, as on any set.
                if (row.done && row.autoTicked) {
                    const flow = flowAfterTick(session.exercises, exercise.key, setKey)
                    set({
                        session: {
                            ...mapSets(session, (x) => (x.key === setKey ? { ...x, autoTicked: false, autoFilled: [] } : x)),
                            current: flow.current,
                            rest: flow.restSeconds
                                ? { endsAt: Date.now() + flow.restSeconds * 1000, total: flow.restSeconds }
                                : session.rest,
                            timer: session.timer?.setKey === setKey ? null : session.timer,
                        },
                    })
                    return { ok: true }
                }

                if (row.done) {
                    set((state) =>
                        withSession(state, (s) => ({
                            ...mapSets(s, (x) =>
                                x.key === setKey ? { ...x, done: false, autoTicked: false, autoFilled: [] } : x
                            ),
                            current: { exerciseKey: exercise.key, setKey },
                        }))
                    )
                    return { ok: true }
                }

                const filled = fillForTick(exercise, row, context.previous ?? null, context.required ?? measureSpec(exercise.measure).required)
                if ("missing" in filled) return { ok: false, field: filled.missing }

                const ticked = mapSets(session, (x) =>
                    x.key === setKey ? { ...x, values: filled.values, done: true, autoTicked: false, autoFilled: [] } : x
                )
                const flow = flowAfterTick(ticked.exercises, exercise.key, setKey)
                set({
                    session: {
                        ...ticked,
                        current: flow.current,
                        rest: flow.restSeconds ? { endsAt: Date.now() + flow.restSeconds * 1000, total: flow.restSeconds } : ticked.rest,
                        timer: ticked.timer?.setKey === setKey ? null : ticked.timer,
                    },
                })
                return { ok: true }
            },

            autoTick: (setKey, context = {}) => {
                const session = get().session
                const found = session && findSet(session, setKey)
                if (!session || !found) return false
                const next = autoTickSet(found.exercise, found.set, context.previous ?? null, context.required)
                if (!next) return false
                const ticked = mapSets(session, (x) => (x.key === setKey ? next : x))
                const flow = flowAfterTick(ticked.exercises, found.exercise.key, setKey)
                // The pointer moves on like a ✓, but the REST stays as it was:
                // only a manual tick starts the rest timer.
                set({ session: { ...ticked, current: flow.current } })
                return true
            },

            startRest: (seconds) =>
                set((state) =>
                    withSession(state, (s) => ({
                        ...s,
                        rest: seconds > 0 ? { endsAt: Date.now() + seconds * 1000, total: seconds } : null,
                    }))
                ),

            adjustRest: (delta) =>
                set((state) =>
                    withSession(state, (s) => {
                        if (!s.rest) return s
                        const now = Date.now()
                        const endsAt = Math.max(now, s.rest.endsAt + delta * 1000)
                        const remaining = Math.round((endsAt - now) / 1000)
                        return { ...s, rest: { endsAt, total: Math.max(remaining, s.rest.total + delta, 1) } }
                    })
                ),

            skipRest: () => set((state) => withSession(state, (s) => ({ ...s, rest: null }))),

            startTimer: (setKey, kind, durationSeconds, leadIn = kind === "countdown") =>
                set((state) =>
                    withSession(state, (s) => ({
                        ...s,
                        timer: {
                            setKey,
                            kind,
                            startedAt: Date.now() + (leadIn ? LEAD_IN_MS : 0),
                            durationMs: durationSeconds != null ? durationSeconds * 1000 : null,
                            pausedAt: null,
                            pausedTotalMs: 0,
                        },
                    }))
                ),

            pauseTimer: () =>
                set((state) =>
                    withSession(state, (s) =>
                        s.timer && s.timer.pausedAt == null ? { ...s, timer: { ...s.timer, pausedAt: Date.now() } } : s
                    )
                ),

            resumeTimer: () =>
                set((state) =>
                    withSession(state, (s) => {
                        if (!s.timer || s.timer.pausedAt == null) return s
                        return {
                            ...s,
                            timer: { ...s.timer, pausedTotalMs: s.timer.pausedTotalMs + (Date.now() - s.timer.pausedAt), pausedAt: null },
                        }
                    })
                ),

            cancelTimer: () => set((state) => withSession(state, (s) => ({ ...s, timer: null }))),

            completeTimer: (seconds) => {
                const session = get().session
                const timer = session?.timer
                if (!session || !timer) return null
                const found = findSet(session, timer.setKey)
                const field = found ? measureSpec(found.exercise.measure).timerField ?? "seconds" : "seconds"
                const value =
                    seconds ??
                    (timer.durationMs != null && timer.kind === "countdown"
                        ? timer.durationMs / 1000
                        : Math.round(Math.max(0, timerElapsedMs(timer)) / 10) / 100)
                set({
                    session: {
                        ...mapSets(session, (x) => (x.key === timer.setKey ? { ...x, values: { ...x.values, [field]: value } } : x)),
                        timer: null,
                    },
                })
                return value
            },

            rename: (name) => set((state) => withSession(state, (s) => ({ ...s, name: name.trim().slice(0, 80) || s.name }))),

            discard: () => set({ session: null }),
            clear: () => set({ session: null }),
        }),
        {
            name: LIVE_STORAGE_KEY,
            version: VERSION,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({ session: state.session }),
            merge: (persisted, current) => ({ ...current, session: sessionFromStorage(persisted) }),
            // Any other version, older or NEWER, is checked the same way; what
            // doesn't parse is dropped, never a crash.
            migrate: (persisted, version) => ({ session: version > VERSION ? null : sessionFromStorage(persisted) }),
        }
    )
)

/** The session, only when it is the signed-in user's (the owner rule). */
export function useMyLiveSession(): LiveSession | null {
    const userId = useAuthStore((s) => s.user?.id ?? null)
    const session = useLiveSessionStore((s) => s.session)
    return session && userId && session.userId === userId ? session : null
}

/** For code outside React (the runner, start points). */
export const getMyLiveSession = (): LiveSession | null => {
    const session = useLiveSessionStore.getState().session
    const userId = signedInUserId()
    return session && userId && session.userId === userId ? session : null
}
