// @vitest-environment jsdom
/**
 * The live session store: the session kept on this phone. Pins the owner
 * rule (another account on the same phone never sees it), that a broken or
 * newer-version blob in localStorage is dropped whole rather than half-loaded
 * (and a version-1 blob, from before programs, loads with no program day),
 * starting a program day, the limits, and the clock bookkeeping a reload depends on (rest end, timer
 * lead-in, pauses, what a finished timer writes).
 */

import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import type { ExerciseItem, RoutineDetail, RoutineEntry } from "../types"
import { emptySetValues } from "../types"
import { LIVE_STORAGE_KEY, getMyLiveSession, useLiveSessionStore, useMyLiveSession } from "./liveSession.store"
import { LIMIT_MESSAGES, type LiveExercise, type LiveSession, type LiveSet } from "./liveSessionLogic"

const NOW = Date.parse("2026-12-06T10:00:00Z")

const item = (overrides: Partial<ExerciseItem> = {}, defaults: Partial<ExerciseItem["defaults"]> = {}): ExerciseItem => ({
  id: "ex-1",
  slug: null,
  name: "Push-ups",
  sport_ids: [],
  category: { key: "strength", name: "Strength", icon: "" },
  level: "",
  measure: "reps",
  per_side: false,
  spaces: [],
  equipment: [],
  needs_partner: false,
  access: "free",
  locked: false,
  is_custom: false,
  thumb_url: null,
  media_kinds: [],
  defaults: {
    sets: 3,
    reps: 10,
    seconds: null,
    count: null,
    distance_m: null,
    attempts: null,
    weight_kg: null,
    rest_seconds: 60,
    ...defaults,
  },
  pb: null,
  ...overrides,
})

const entry = (id: string, exercise: Partial<RoutineEntry["exercise"]> = {}, overrides: Partial<RoutineEntry> = {}): RoutineEntry => ({
  id,
  exercise: {
    id: `ex-${id}`,
    name: id,
    measure: "reps",
    per_side: false,
    category_key: "strength",
    thumb_url: null,
    locked: false,
    available: true,
    ...exercise,
  },
  order: 0,
  group: null,
  sets: 2,
  reps: 10,
  seconds: null,
  count: null,
  distance_m: null,
  attempts: null,
  weight_kg: null,
  rest_seconds: 45,
  notes: "",
  ...overrides,
})

const routine = (items: RoutineEntry[], overrides: Partial<RoutineDetail> = {}): RoutineDetail => ({
  id: "r-1",
  name: "Morning",
  description: "",
  sport_ids: ["football"],
  focus: "",
  level: "",
  access: "free",
  locked: false,
  is_official: false,
  folder: "",
  exercises_count: items.length,
  estimated_minutes: 0,
  equipment: [],
  spaces: [],
  last_used_at: null,
  updated_at: null,
  preview: [],
  thumb_url: null,
  items,
  ...overrides,
})

let seq = 0
const row = (side: LiveSet["side"] = "", overrides: Partial<LiveSet> = {}): LiveSet => ({
  key: `set-${(seq += 1)}`,
  side,
  values: emptySetValues(),
  target: null,
  done: false,
  ...overrides,
})

const liveExercise = (key: string, sets: LiveSet[], overrides: Partial<LiveExercise> = {}): LiveExercise => ({
  key,
  exerciseId: `id-${key}`,
  name: key,
  measure: "reps",
  perSide: false,
  categoryKey: "strength",
  thumbUrl: null,
  group: null,
  restSeconds: 60,
  notes: "",
  sets,
  ...overrides,
})

const liveSession = (exercises: LiveExercise[], overrides: Partial<LiveSession> = {}): LiveSession => ({
  userId: "u1",
  clientId: "client-1",
  startedAt: NOW,
  routineId: null,
  programDayId: null,
  name: "Training session",
  sportId: null,
  exercises,
  rest: null,
  timer: null,
  current: null,
  ...overrides,
})

const store = () => useLiveSessionStore.getState()
const session = () => useLiveSessionStore.getState().session!
const signIn = (id: string | null) =>
  useAuthStore.setState({ user: id ? { id, role: "player" } : null, actorType: "user", accessToken: "t" } as never)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  useLiveSessionStore.setState({ session: null })
  localStorage.clear()
  signIn("u1")
})

afterEach(() => {
  vi.useRealTimers()
})

describe("the owner rule", () => {
  it("shows the session only to the user who started it", () => {
    useLiveSessionStore.setState({ session: liveSession([], { userId: "u2" }) })
    expect(getMyLiveSession()).toBeNull()
    const { result, rerender } = renderHook(() => useMyLiveSession())
    expect(result.current).toBeNull()

    signIn("u2")
    rerender()
    expect(result.current?.userId).toBe("u2")
    expect(getMyLiveSession()?.userId).toBe("u2")
  })

  it("is nobody's when signed out, and nothing starts", () => {
    useLiveSessionStore.setState({ session: liveSession([]) })
    signIn(null)
    expect(getMyLiveSession()).toBeNull()
    useLiveSessionStore.setState({ session: null })
    expect(store().startEmpty()).toBe(false)
    expect(store().startWithExercises([item()], 60)).toBe(false)
    expect(store().startFromRoutine(routine([entry("a")]), 60)).toBeNull()
    expect(store().session).toBeNull()
  })
})

describe("storage", () => {
  const blob = (state: unknown, version = 1) => localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify({ state, version }))

  it("comes back from a valid blob", async () => {
    const saved = liveSession([liveExercise("a", [row("", { done: true, values: { ...emptySetValues(), reps: 5 } })])])
    blob({ session: saved })
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session).toEqual(saved)
  })

  it("drops a blob that doesn't parse, whole", async () => {
    // Something in memory first, so "dropped" can't pass by staying null.
    useLiveSessionStore.setState({ session: liveSession([], { clientId: "in-memory" }) })
    const broken = { ...liveSession([liveExercise("a", [row()])]), exercises: [{ key: "a", name: 3 }] }
    blob({ session: broken })
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session).toBeNull()

    blob({ session: { ...liveSession([]), userId: "" } })
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session).toBeNull()

    blob({ session: { ...liveSession([]), timer: { setKey: "x", kind: "sideways" } } })
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session).toBeNull()
  })

  it("drops a blob written by a newer version, even a valid one", async () => {
    blob({ session: liveSession([]) }, 3)
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session).toBeNull()
  })

  it("a version-1 blob (before programs) loads, with no program day", async () => {
    const { programDayId: _gone, ...before } = liveSession([liveExercise("a", [row()])], { routineId: "r-1" })
    void _gone
    blob({ session: before }, 1)
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session?.routineId).toBe("r-1")
    expect(store().session?.programDayId).toBeNull()
    expect(store().session?.exercises).toHaveLength(1)
  })

  it("keeps a program day through a reload", async () => {
    blob({ session: liveSession([], { routineId: "r-1", programDayId: "day-2" }) }, 2)
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session?.programDayId).toBe("day-2")
  })

  it("checks an older version's blob the same way", async () => {
    blob({ session: liveSession([]) }, 0)
    await useLiveSessionStore.persist.rehydrate()
    expect(store().session?.clientId).toBe("client-1")
  })

  it("writes the session under its key", () => {
    store().startEmpty()
    const written = JSON.parse(localStorage.getItem(LIVE_STORAGE_KEY) ?? "{}")
    expect(written.version).toBe(2)
    expect(written.state.session.userId).toBe("u1")
  })
})

describe("starting", () => {
  it("startFromRoutine: the routine's name, id, its one sport, and the skipped count", () => {
    const result = store().startFromRoutine(
      routine([entry("a"), entry("b", { available: false }), entry("c", {}, { rest_seconds: 15 })]),
      90
    )
    expect(result).toEqual({ skipped: 1 })
    const s = session()
    expect(s.userId).toBe("u1")
    expect(s.routineId).toBe("r-1")
    expect(s.name).toBe("Morning")
    expect(s.sportId).toBe("football")
    expect(s.startedAt).toBe(NOW)
    expect(s.exercises.map((ex) => ex.restSeconds)).toEqual([45, 15])
    expect(s.current?.setKey).toBe(s.exercises[0].sets[0].key)
  })

  it("startFromProgramDay: the program day, the routine, and the name 'Program · Week n · Day m'", () => {
    const result = store().startFromProgramDay(
      { name: "First touch" },
      { id: "day-2", week: 1, order: 2 },
      routine([entry("a"), entry("b", { available: false })]),
      60
    )
    expect(result).toEqual({ skipped: 1 })
    const s = session()
    expect(s.programDayId).toBe("day-2")
    expect(s.routineId).toBe("r-1")
    expect(s.name).toBe("First touch · Week 1 · Day 2")
    expect(s.sportId).toBe("football")
    expect(s.exercises).toHaveLength(1)
  })

  it("startFromProgramDay: signed out starts nothing; a plain start has no program day", () => {
    store().startFromRoutine(routine([entry("a")]), 60)
    expect(session().programDayId).toBeNull()
    signIn(null)
    useLiveSessionStore.setState({ session: null })
    expect(store().startFromProgramDay({ name: "P" }, { id: "d", week: 1, order: 1 }, routine([entry("a")]), 60)).toBeNull()
    expect(store().session).toBeNull()
  })

  it("startFromRoutine: no sport when the routine has several", () => {
    store().startFromRoutine(routine([entry("a")], { sport_ids: ["football", "cricket"] }), 60)
    expect(session().sportId).toBeNull()
  })

  it("startEmpty: no exercises, nothing to point at", () => {
    expect(store().startEmpty()).toBe(true)
    expect(session().exercises).toEqual([])
    expect(session().name).toBe("Training session")
    expect(session().current).toBeNull()
  })

  it("startWithExercises: one exercise names the session; never more than the limit", () => {
    store().startWithExercises([item({ name: "Juggling" })], 75)
    expect(session().name).toBe("Juggling")
    expect(session().exercises[0].restSeconds).toBe(75)

    const many = Array.from({ length: 33 }, (_, i) => item({ id: `e${i}`, name: `E${i}` }, { sets: 1 }))
    store().startWithExercises(many, 60)
    expect(session().name).toBe("Training session")
    expect(session().exercises).toHaveLength(30)
  })

  it("a new start replaces whatever was there", () => {
    store().startEmpty()
    const first = session().clientId
    store().startEmpty()
    expect(session().clientId).not.toBe(first)
  })
})

describe("adding", () => {
  it("does nothing without a session", () => {
    expect(store().addExercises([item()], 60)).toEqual({ added: 0, message: null })
  })

  it("adds up to the room and says the exercise limit", () => {
    const exs = Array.from({ length: 29 }, (_, i) => liveExercise(`e${i}`, [row()]))
    useLiveSessionStore.setState({ session: liveSession(exs) })
    const result = store().addExercises([item({ id: "x" }), item({ id: "y" })], 60)
    expect(result).toEqual({ added: 1, message: LIMIT_MESSAGES.exercises })
    expect(session().exercises).toHaveLength(30)
    expect(session().exercises[29].exerciseId).toBe("x")
  })

  it("trims the sets to what fits in the session, then says the sets limit", () => {
    const big = liveExercise("big", Array.from({ length: 299 }, () => row("", { done: true })))
    useLiveSessionStore.setState({ session: liveSession([big]) })
    const result = store().addExercises([item({ id: "x" }), item({ id: "y" })], 60)
    expect(result).toEqual({ added: 1, message: LIMIT_MESSAGES.sets })
    expect(session().exercises[1].sets).toHaveLength(1)
    // The pointer moves to the new, open set.
    expect(session().current?.setKey).toBe(session().exercises[1].sets[0].key)
  })

  it("a per-side exercise needs room for a pair", () => {
    const big = liveExercise("big", Array.from({ length: 299 }, () => row()))
    useLiveSessionStore.setState({ session: liveSession([big]) })
    expect(store().addExercises([item({ per_side: true })], 60)).toEqual({ added: 0, message: LIMIT_MESSAGES.sets })
  })

  it("addSet copies the last row of the same side and says each limit", () => {
    const sided = liveExercise(
      "a",
      [
        row("left", { values: { ...emptySetValues(), reps: 6 }, target: { reps: 8 } }),
        row("right", { values: { ...emptySetValues(), reps: 7 } }),
      ],
      { perSide: true }
    )
    useLiveSessionStore.setState({ session: liveSession([sided]) })
    expect(store().addSet("a")).toBeNull()
    const sets = session().exercises[0].sets
    expect(sets.map((s) => s.side)).toEqual(["left", "right", "left", "right"])
    expect(sets[2].values.reps).toBe(6)
    expect(sets[2].target).toEqual({ reps: 8 })
    expect(sets[3].values.reps).toBe(7)
    expect(sets[2].done).toBe(false)

    const full = liveExercise("f", Array.from({ length: 30 }, () => row()))
    const almost = liveExercise("p", Array.from({ length: 29 }, () => row("left")), { perSide: true })
    useLiveSessionStore.setState({ session: liveSession([full, almost]) })
    expect(store().addSet("f")).toBe(LIMIT_MESSAGES.setsPerExercise)
    expect(store().addSet("p")).toBe(LIMIT_MESSAGES.setsPerExercise)

    const room = Array.from({ length: 10 }, (_, i) => liveExercise(`r${i}`, Array.from({ length: 30 }, () => row())))
    useLiveSessionStore.setState({ session: liveSession([...room, liveExercise("z", [row()])]) })
    expect(store().addSet("z")).toBe(LIMIT_MESSAGES.sets)
    expect(store().addSet("missing")).toBeNull()
  })
})

describe("ticking and rest", () => {
  const start = () => {
    const a = liveExercise("a", [row("", { values: { ...emptySetValues(), reps: 10 } }), row()], { restSeconds: 90 })
    const b = liveExercise("b", [row()])
    useLiveSessionStore.setState({ session: liveSession([a, b], { current: { exerciseKey: "a", setKey: a.sets[0].key } }) })
    return { a, b }
  }

  it("a tick marks the set, moves the pointer and starts the exercise's rest", () => {
    const { a } = start()
    expect(store().toggleDone(a.sets[0].key)).toEqual({ ok: true })
    const s = session()
    expect(s.exercises[0].sets[0].done).toBe(true)
    expect(s.current).toEqual({ exerciseKey: "a", setKey: a.sets[1].key })
    expect(s.rest).toEqual({ endsAt: NOW + 90_000, total: 90 })
  })

  it("a missing required field refuses the tick and names it", () => {
    const { a } = start()
    expect(store().toggleDone(a.sets[1].key)).toEqual({ ok: false, field: "reps" })
    expect(session().exercises[0].sets[1].done).toBe(false)
    // Last time fills it.
    expect(store().toggleDone(a.sets[1].key, { previous: { reps: 4 } })).toEqual({ ok: true })
    expect(session().exercises[0].sets[1].values.reps).toBe(4)
  })

  it("untick puts the pointer back on that set", () => {
    const { a } = start()
    store().toggleDone(a.sets[0].key)
    store().toggleDone(a.sets[0].key)
    expect(session().exercises[0].sets[0].done).toBe(false)
    expect(session().current).toEqual({ exerciseKey: "a", setKey: a.sets[0].key })
  })

  it("ticking the timer's set stops the timer", () => {
    const { a } = start()
    store().startTimer(a.sets[0].key, "stopwatch", null)
    store().toggleDone(a.sets[0].key)
    expect(session().timer).toBeNull()
  })

  it("adjustRest moves the end but never before now; skip ends it", () => {
    store().startEmpty()
    store().startRest(10)
    expect(session().rest).toEqual({ endsAt: NOW + 10_000, total: 10 })
    store().adjustRest(15)
    expect(session().rest).toEqual({ endsAt: NOW + 25_000, total: 25 })
    store().adjustRest(-15)
    store().adjustRest(-15)
    expect(session().rest?.endsAt).toBe(NOW)
    expect(session().rest!.total).toBeGreaterThanOrEqual(1)
    store().skipRest()
    expect(session().rest).toBeNull()
    store().startRest(0)
    expect(session().rest).toBeNull()
  })
})

describe("timers", () => {
  const withSet = (measure = "time") => {
    const a = liveExercise("a", [row()], { measure })
    useLiveSessionStore.setState({ session: liveSession([a]) })
    return a.sets[0].key
  }

  it("a countdown starts after a 3 s lead-in; a stopwatch at once", () => {
    const key = withSet()
    store().startTimer(key, "countdown", 30)
    expect(session().timer).toEqual({
      setKey: key,
      kind: "countdown",
      startedAt: NOW + 3000,
      durationMs: 30_000,
      pausedAt: null,
      pausedTotalMs: 0,
    })
    store().startTimer(key, "countdown", 30, false)
    expect(session().timer?.startedAt).toBe(NOW)
    store().startTimer(key, "stopwatch", null)
    expect(session().timer).toMatchObject({ kind: "stopwatch", startedAt: NOW, durationMs: null })
  })

  it("pause and resume add up the paused time", () => {
    const key = withSet()
    store().startTimer(key, "stopwatch", null)
    vi.advanceTimersByTime(2_000)
    store().pauseTimer()
    expect(session().timer?.pausedAt).toBe(NOW + 2_000)
    vi.advanceTimersByTime(1_000)
    store().pauseTimer()
    expect(session().timer?.pausedAt).toBe(NOW + 2_000)
    vi.advanceTimersByTime(4_000)
    store().resumeTimer()
    expect(session().timer).toMatchObject({ pausedAt: null, pausedTotalMs: 5_000 })
    store().resumeTimer()
    expect(session().timer?.pausedTotalMs).toBe(5_000)
  })

  it("a finished countdown writes its duration into seconds", () => {
    const key = withSet()
    store().startTimer(key, "countdown", 45)
    vi.advanceTimersByTime(60_000)
    expect(store().completeTimer()).toBe(45)
    expect(session().timer).toBeNull()
    expect(session().exercises[0].sets[0].values.seconds).toBe(45)
  })

  it("a stopped stopwatch writes the elapsed time to 2 dp, less the pauses", () => {
    const key = withSet("time_to_complete")
    store().startTimer(key, "stopwatch", null)
    vi.advanceTimersByTime(10_000)
    store().pauseTimer()
    vi.advanceTimersByTime(5_000)
    store().resumeTimer()
    vi.advanceTimersByTime(2_346)
    expect(store().completeTimer()).toBe(12.35)
    expect(session().exercises[0].sets[0].values.seconds).toBe(12.35)
  })

  it("a value passed in wins; nothing happens without a timer", () => {
    const key = withSet()
    expect(store().completeTimer()).toBeNull()
    store().startTimer(key, "countdown", 30)
    expect(store().completeTimer(17.5)).toBe(17.5)
    expect(session().exercises[0].sets[0].values.seconds).toBe(17.5)
  })

  it("cancel stops the timer without writing", () => {
    const key = withSet()
    store().startTimer(key, "countdown", 30)
    store().cancelTimer()
    expect(session().timer).toBeNull()
    expect(session().exercises[0].sets[0].values.seconds).toBeNull()
  })
})

describe("ending", () => {
  it("discard and clear both drop the session, from storage too", () => {
    store().startEmpty()
    store().discard()
    expect(store().session).toBeNull()
    expect(JSON.parse(localStorage.getItem(LIVE_STORAGE_KEY)!).state.session).toBeNull()
    store().startEmpty()
    store().clear()
    expect(store().session).toBeNull()
  })

  it("rename trims to 80 and ignores a blank name", () => {
    store().startEmpty()
    store().rename("  Legs day  ")
    expect(session().name).toBe("Legs day")
    store().rename("   ")
    expect(session().name).toBe("Legs day")
    store().rename("x".repeat(100))
    expect(session().name).toHaveLength(80)
  })
})

describe("auto-tick (typed but not ticked)", () => {
  const start = () => {
    const a = liveExercise("a", [row("", { values: { ...emptySetValues(), reps: 10 } }), row()], { restSeconds: 90 })
    useLiveSessionStore.setState({ session: liveSession([a], { current: { exerciseKey: "a", setKey: a.sets[0].key } }) })
    return { a }
  }

  it("ticks the set and moves the pointer, but starts no rest", () => {
    const { a } = start()

    expect(store().autoTick(a.sets[0].key)).toBe(true)

    const s = session()
    expect(s.exercises[0].sets[0]).toMatchObject({ done: true, autoTicked: true })
    expect(s.current).toEqual({ exerciseKey: "a", setKey: a.sets[1].key })
    expect(s.rest).toBeNull()
  })

  it("does nothing to an empty set", () => {
    const { a } = start()

    expect(store().autoTick(a.sets[1].key)).toBe(false)
    expect(session().exercises[0].sets[1].done).toBe(false)
  })

  it("the ✓ on an auto-ticked set confirms it and starts the rest, never un-ticks", () => {
    // iOS Safari: tapping ✓ blurs the field first, which auto-ticks, and the
    // tap then lands on an already-done set. Un-ticking there would undo it.
    const { a } = start()
    store().autoTick(a.sets[0].key)

    expect(store().toggleDone(a.sets[0].key)).toEqual({ ok: true })

    const tickedRow = session().exercises[0].sets[0]
    expect(tickedRow.done).toBe(true)
    expect(tickedRow.autoTicked).toBe(false)
    expect(session().rest).toEqual({ endsAt: NOW + 90_000, total: 90 })
  })

  it("clearing what was typed un-ticks it", () => {
    const { a } = start()
    store().autoTick(a.sets[0].key)

    store().updateValues(a.sets[0].key, { reps: null })

    expect(session().exercises[0].sets[0].done).toBe(false)
  })
})

