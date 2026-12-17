/**
 * The live session's pure rules. These decide what a player sees after every
 * ✓ (where the pointer goes, whether a rest starts), what a ✓ fills in on its
 * own, how the clocks read across pauses, and exactly what the server is sent
 * when the session is saved (only ticked sets, the TRAINING zone's date, the
 * session's own client_id so a resend is the same session).
 */

import { describe, expect, it } from "vitest"

import type { ExerciseItem, LoggedSet, RoutineDetail, RoutineEntry } from "../types"
import { emptySetValues } from "../types"
import {
  LEAD_IN_MS,
  LIMIT_MESSAGES,
  LIVE_LIMITS,
  autoTickSet,
  buildSessionPayload,
  circuitOf,
  editSetValues,
  exerciseFromItem,
  exerciseRoom,
  exercisesFromRoutine,
  fillForTick,
  firstOpen,
  flowAfterTick,
  newSession,
  previousFor,
  recordFieldVsPrevious,
  restRemainingMs,
  roundOf,
  timerElapsedMs,
  timerRemainingMs,
  totalSets,
  type LiveExercise,
  type LiveSession,
  type LiveSet,
} from "./liveSessionLogic"

// ── Fixtures ──────────────────────────────────────────────────

const item = (overrides: Partial<ExerciseItem> = {}): ExerciseItem => ({
  id: "ex-1",
  slug: null,
  name: "Push-ups",
  sport_ids: [],
  category: { key: "strength", name: "Strength", icon: "" },
  level: "beginner",
  measure: "reps",
  per_side: false,
  spaces: [],
  equipment: [],
  needs_partner: false,
  access: "free",
  locked: false,
  is_custom: false,
  thumb_url: "https://cdn/x.jpg",
  media_kinds: [],
  defaults: {
    sets: 3,
    reps: 10,
    seconds: null,
    count: null,
    distance_m: null,
    attempts: null,
    weight_kg: null,
    rest_seconds: 90,
  },
  pb: null,
  ...overrides,
})

const entry = (overrides: Partial<RoutineEntry> = {}, exercise: Partial<RoutineEntry["exercise"]> = {}): RoutineEntry => ({
  id: "entry-1",
  exercise: {
    id: "ex-1",
    name: "Push-ups",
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
  reps: 12,
  seconds: null,
  count: null,
  distance_m: null,
  attempts: null,
  weight_kg: null,
  rest_seconds: 45,
  notes: "",
  ...overrides,
})

const routine = (items: RoutineEntry[]): RoutineDetail => ({
  id: "r-1",
  name: "Morning",
  description: "",
  sport_ids: [],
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
})

let seq = 0
const set = (side: LiveSet["side"] = "", overrides: Partial<LiveSet> = {}): LiveSet => ({
  key: `s${(seq += 1)}`,
  side,
  values: emptySetValues(),
  target: null,
  done: false,
  ...overrides,
})

const exercise = (key: string, sets: LiveSet[], overrides: Partial<LiveExercise> = {}): LiveExercise => ({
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

/** The same exercises with one set ticked, as the store hands them to flowAfterTick. */
const tick = (exercises: LiveExercise[], setKey: string): LiveExercise[] =>
  exercises.map((ex) => ({ ...ex, sets: ex.sets.map((s) => (s.key === setKey ? { ...s, done: true } : s)) }))

const session = (exercises: LiveExercise[], overrides: Partial<LiveSession> = {}): LiveSession => ({
  userId: "u1",
  clientId: "client-1",
  startedAt: Date.parse("2026-12-06T10:00:00Z"),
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

// ── Building ──────────────────────────────────────────────────

describe("exerciseFromItem", () => {
  it("rests the player's default, not the exercise's, and its defaults become targets", () => {
    const ex = exerciseFromItem(item(), 45)
    expect(ex.restSeconds).toBe(45)
    expect(ex.exerciseId).toBe("ex-1")
    expect(ex.name).toBe("Push-ups")
    expect(ex.categoryKey).toBe("strength")
    expect(ex.thumbUrl).toBe("https://cdn/x.jpg")
    expect(ex.group).toBeNull()
    expect(ex.sets).toHaveLength(3)
    for (const row of ex.sets) {
      expect(row.target).toEqual({ reps: 10 })
      expect(row.values).toEqual(emptySetValues())
      expect(row.done).toBe(false)
      expect(row.side).toBe("")
    }
    expect(new Set(ex.sets.map((row) => row.key)).size).toBe(3)
  })

  it("gives a per-side exercise a left/right pair per set", () => {
    const ex = exerciseFromItem(item({ per_side: true, defaults: { ...item().defaults, sets: 2 } }), 60)
    expect(ex.perSide).toBe(true)
    expect(ex.sets.map((row) => row.side)).toEqual(["left", "right", "left", "right"])
  })

  it("has no target when the exercise has no defaults, and clamps the set count", () => {
    const bare = { ...item().defaults, reps: null, sets: 0 }
    const none = exerciseFromItem(item({ defaults: bare }), 60)
    expect(none.sets).toHaveLength(1)
    expect(none.sets[0].target).toBeNull()

    const many = exerciseFromItem(item({ defaults: { ...bare, sets: 99 } }), 60)
    expect(many.sets).toHaveLength(LIVE_LIMITS.setsPerExercise)
  })

  it("keeps every target field the exercise has", () => {
    const ex = exerciseFromItem(
      item({ measure: "weight_reps", defaults: { ...item().defaults, sets: 1, reps: 8, weight_kg: 40 } }),
      60
    )
    expect(ex.sets[0].target).toEqual({ reps: 8, weight_kg: 40 })
  })
})

describe("exercisesFromRoutine", () => {
  it("keeps the available items (locked ones too) and counts the rest as skipped", () => {
    const built = exercisesFromRoutine(
      routine([
        entry({ id: "a" }, { id: "ex-a", name: "A" }),
        entry({ id: "b" }, { id: "ex-b", name: "B", available: false }),
        entry({ id: "c" }, { id: "ex-c", name: "C", locked: true }),
      ])
    )
    expect(built.skipped).toBe(1)
    expect(built.exercises.map((ex) => ex.name)).toEqual(["A", "C"])
  })

  it("carries the item's rest, group, notes and targets", () => {
    const built = exercisesFromRoutine(
      routine([
        entry(
          { group: 2, rest_seconds: 30, notes: "Slow", sets: 3, reps: null, seconds: 40 },
          { measure: "time", per_side: true, category_key: "core", thumb_url: "t.jpg" }
        ),
      ])
    )
    const [ex] = built.exercises
    expect(ex.group).toBe(2)
    expect(ex.restSeconds).toBe(30)
    expect(ex.notes).toBe("Slow")
    expect(ex.measure).toBe("time")
    expect(ex.categoryKey).toBe("core")
    expect(ex.thumbUrl).toBe("t.jpg")
    expect(ex.sets).toHaveLength(6)
    expect(ex.sets[0].target).toEqual({ seconds: 40 })
  })

  it("never builds more than the exercise limit", () => {
    const items = Array.from({ length: 35 }, (_, i) => entry({ id: `e${i}` }, { id: `ex-${i}` }))
    const built = exercisesFromRoutine(routine(items))
    expect(built.exercises).toHaveLength(LIVE_LIMITS.exercises)
    expect(built.skipped).toBe(0)
  })
})

describe("newSession", () => {
  it("starts at now with its own client id, pointing at the first set", () => {
    const exs = [exercise("a", [set(), set()])]
    const one = newSession("u1", exs, {}, 1000)
    const two = newSession("u1", exs, {}, 1000)
    expect(one.userId).toBe("u1")
    expect(one.startedAt).toBe(1000)
    expect(one.name).toBe("Training session")
    expect(one.routineId).toBeNull()
    expect(one.sportId).toBeNull()
    expect(one.rest).toBeNull()
    expect(one.timer).toBeNull()
    expect(one.clientId).toBeTruthy()
    expect(one.clientId).not.toBe(two.clientId)
    expect(one.current).toEqual({ exerciseKey: "a", setKey: exs[0].sets[0].key })
  })

  it("takes a routine id, name and sport; an empty session points nowhere", () => {
    const s = newSession("u1", [], { routineId: "r-1", name: "Legs", sportId: "football" })
    expect(s.routineId).toBe("r-1")
    expect(s.programDayId).toBeNull()
    expect(s.name).toBe("Legs")
    expect(s.sportId).toBe("football")
    expect(s.current).toBeNull()
  })
})

// ── Counting ──────────────────────────────────────────────────

describe("counting and limits", () => {
  it("LIVE_LIMITS and their sentences", () => {
    expect(LIVE_LIMITS).toEqual({ exercises: 30, setsPerExercise: 30, sets: 300 })
    expect(LIMIT_MESSAGES.exercises).toBe("You can add up to 30 exercises.")
    expect(LIMIT_MESSAGES.setsPerExercise).toBe("You can add up to 30 sets to an exercise.")
    expect(LIMIT_MESSAGES.sets).toBe("You can add up to 300 sets in a session.")
  })

  it("totalSets adds every row; exerciseRoom never goes below 0", () => {
    const exs = [exercise("a", [set(), set()]), exercise("b", [set("left"), set("right"), set("left")])]
    expect(totalSets(exs)).toBe(5)
    expect(exerciseRoom(exs)).toBe(28)
    const full = Array.from({ length: 31 }, (_, i) => exercise(`e${i}`, []))
    expect(exerciseRoom(full)).toBe(0)
  })

  it("firstOpen skips ticked sets and empty exercises; null when all are ticked", () => {
    const a = exercise("a", [set("", { done: true })])
    const b = exercise("b", [])
    const c = exercise("c", [set("", { done: true }), set()])
    expect(firstOpen([a, b, c])).toEqual({ exerciseKey: "c", setKey: c.sets[1].key })
    expect(firstOpen([a])).toBeNull()
  })

  it("roundOf: a left/right pair is one round", () => {
    const sided = exercise("a", [], { perSide: true })
    expect([0, 1, 2, 3, 4].map((i) => roundOf(sided, i))).toEqual([0, 0, 1, 1, 2])
    const plain = exercise("b", [])
    expect([0, 1, 2].map((i) => roundOf(plain, i))).toEqual([0, 1, 2])
  })

  it("circuitOf: the group's members in order, null outside a group or alone in one", () => {
    const a = exercise("a", [], { group: 1 })
    const b = exercise("b", [], { group: null })
    const c = exercise("c", [], { group: 1 })
    const d = exercise("d", [], { group: 2 })
    const all = [a, b, c, d]
    expect(circuitOf(all, a)?.map((ex) => ex.key)).toEqual(["a", "c"])
    expect(circuitOf(all, b)).toBeNull()
    expect(circuitOf(all, d)).toBeNull()
  })
})

// ── Flow ──────────────────────────────────────────────────────

describe("flowAfterTick", () => {
  it("outside a circuit: the next set, with the exercise's rest", () => {
    const a = exercise("a", [set(), set(), set()], { restSeconds: 75 })
    const exs = tick([a], a.sets[0].key)
    expect(flowAfterTick(exs, "a", a.sets[0].key)).toEqual({
      current: { exerciseKey: "a", setKey: a.sets[1].key },
      restSeconds: 75,
    })
  })

  it("goes on to the next exercise after the last set of one", () => {
    const a = exercise("a", [set("", { done: true }), set()], { restSeconds: 30 })
    const b = exercise("b", [set()])
    const exs = tick([a, b], a.sets[1].key)
    expect(flowAfterTick(exs, "a", a.sets[1].key)).toEqual({
      current: { exerciseKey: "b", setKey: b.sets[0].key },
      restSeconds: 30,
    })
  })

  it("a per-side pair: left goes straight into right, then rest before the next pair", () => {
    const a = exercise("a", [set("left"), set("right"), set("left"), set("right")], { perSide: true, restSeconds: 40 })
    const afterLeft = tick([a], a.sets[0].key)
    expect(flowAfterTick(afterLeft, "a", a.sets[0].key)).toEqual({
      current: { exerciseKey: "a", setKey: a.sets[1].key },
      restSeconds: null,
    })
    const afterRight = tick(afterLeft, a.sets[1].key)
    expect(flowAfterTick(afterRight, "a", a.sets[1].key)).toEqual({
      current: { exerciseKey: "a", setKey: a.sets[2].key },
      restSeconds: 40,
    })
  })

  it("no rest after the session's last open set, nor when rest is 0", () => {
    const a = exercise("a", [set("", { done: true }), set()], { restSeconds: 60 })
    const exs = tick([a], a.sets[1].key)
    expect(flowAfterTick(exs, "a", a.sets[1].key)).toEqual({ current: null, restSeconds: null })

    const b = exercise("b", [set(), set()], { restSeconds: 0 })
    const exs2 = tick([b], b.sets[0].key)
    expect(flowAfterTick(exs2, "b", b.sets[0].key).restSeconds).toBeNull()
  })

  it("an open set earlier in the session is picked up after the end", () => {
    const a = exercise("a", [set(), set()], { restSeconds: 20 })
    const exs = tick(tick([a], a.sets[1].key), a.sets[1].key)
    // Ticked the last row while the first is still open.
    expect(flowAfterTick(exs, "a", a.sets[1].key)).toEqual({
      current: { exerciseKey: "a", setKey: a.sets[0].key },
      restSeconds: 20,
    })
  })

  it("a circuit goes round-robin, resting only after each round", () => {
    const a = exercise("a", [set(), set()], { group: 1, restSeconds: 15 })
    const b = exercise("b", [set(), set()], { group: 1, restSeconds: 90 })
    const c = exercise("c", [set()])
    let exs = [a, b, c]

    exs = tick(exs, a.sets[0].key)
    expect(flowAfterTick(exs, "a", a.sets[0].key)).toEqual({
      current: { exerciseKey: "b", setKey: b.sets[0].key },
      restSeconds: null,
    })

    exs = tick(exs, b.sets[0].key)
    expect(flowAfterTick(exs, "b", b.sets[0].key)).toEqual({
      current: { exerciseKey: "a", setKey: a.sets[1].key },
      restSeconds: 90,
    })

    exs = tick(exs, a.sets[1].key)
    expect(flowAfterTick(exs, "a", a.sets[1].key)).toEqual({
      current: { exerciseKey: "b", setKey: b.sets[1].key },
      restSeconds: null,
    })

    // The circuit is over: the next exercise after it, after the rest.
    exs = tick(exs, b.sets[1].key)
    expect(flowAfterTick(exs, "b", b.sets[1].key)).toEqual({
      current: { exerciseKey: "c", setKey: c.sets[0].key },
      restSeconds: 90,
    })
  })

  it("in a per-side circuit member, the same round's other side comes first", () => {
    const a = exercise("a", [set("left"), set("right")], { group: 1, perSide: true })
    const b = exercise("b", [set()], { group: 1 })
    const exs = tick([a, b], a.sets[0].key)
    expect(flowAfterTick(exs, "a", a.sets[0].key)).toEqual({
      current: { exerciseKey: "a", setKey: a.sets[1].key },
      restSeconds: null,
    })
  })

  it("a circuit member with fewer rounds is skipped in the later rounds", () => {
    const a = exercise("a", [set("", { done: true }), set()], { group: 1, restSeconds: 30 })
    const b = exercise("b", [set("", { done: true })], { group: 1 })
    const c = exercise("c", [set()])
    const exs = tick([a, b, c], a.sets[1].key)
    // b has no second round: the circuit is over, on to c after the rest.
    expect(flowAfterTick(exs, "a", a.sets[1].key)).toEqual({
      current: { exerciseKey: "c", setKey: c.sets[0].key },
      restSeconds: 30,
    })
  })
})

// ── Previous and filling ──────────────────────────────────────

const logged = (order: number, side: string, values: Partial<LoggedSet> = {}): LoggedSet => ({
  ...emptySetValues(),
  order,
  side,
  ...values,
})

describe("previousFor", () => {
  it("is null without last time", () => {
    const a = exercise("a", [set()])
    expect(previousFor(a, a.sets[0], null)).toBeNull()
    expect(previousFor(a, a.sets[0], [])).toBeNull()
  })

  it("matches the same position among the same side, in order", () => {
    const a = exercise("a", [set("left"), set("right"), set("left"), set("right")], { perSide: true })
    const last = [
      logged(3, "right", { reps: 4 }),
      logged(0, "left", { reps: 1 }),
      logged(2, "left", { reps: 3 }),
      logged(1, "right", { reps: 2 }),
    ]
    expect(previousFor(a, a.sets[0], last)?.reps).toBe(1)
    expect(previousFor(a, a.sets[1], last)?.reps).toBe(2)
    expect(previousFor(a, a.sets[2], last)?.reps).toBe(3)
    expect(previousFor(a, a.sets[3], last)?.reps).toBe(4)
  })

  it("falls back to the position among all sets when no side matches, and to the last one past the end", () => {
    const a = exercise("a", [set("left"), set("right"), set("left"), set("right")], { perSide: true })
    const last = [logged(1, "", { reps: 9 }), logged(0, "", { reps: 8 })]
    expect(previousFor(a, a.sets[0], last)?.reps).toBe(8)
    expect(previousFor(a, a.sets[2], last)?.reps).toBe(9)

    const plain = exercise("p", [set(), set(), set()])
    expect(previousFor(plain, plain.sets[2], [logged(0, "", { reps: 5 })])?.reps).toBe(5)
  })
})

describe("fillForTick", () => {
  it("fills a missing required field from the target first", () => {
    const row = set("", { target: { reps: 10 } })
    const out = fillForTick(exercise("a", [row]), row, { reps: 7 })
    expect(out).toEqual({ values: { ...emptySetValues(), reps: 10 } })
  })

  it("then from last time", () => {
    const row = set()
    expect(fillForTick(exercise("a", [row]), row, { reps: 7 })).toEqual({ values: { ...emptySetValues(), reps: 7 } })
  })

  it("keeps what was typed", () => {
    const row = set("", { values: { ...emptySetValues(), reps: 0 }, target: { reps: 10 } })
    expect(fillForTick(exercise("a", [row]), row, null)).toEqual({ values: { ...emptySetValues(), reps: 0 } })
  })

  it("names the first field still missing", () => {
    const row = set("", { values: { ...emptySetValues(), reps: 8 } })
    const ex = exercise("a", [row], { measure: "weight_reps" })
    expect(fillForTick(ex, row, null)).toEqual({ missing: "weight_kg" })
    expect(fillForTick(ex, row, { weight_kg: 20 })).toEqual({ values: { ...emptySetValues(), reps: 8, weight_kg: 20 } })
  })

  it("uses the required list it is given", () => {
    const row = set()
    expect(fillForTick(exercise("a", [row]), row, null, [])).toEqual({ values: emptySetValues() })
    expect(fillForTick(exercise("a", [row]), row, null, ["count"])).toEqual({ missing: "count" })
  })
})

// ── Timers ────────────────────────────────────────────────────

describe("timers", () => {
  const timer = (overrides = {}) => ({
    setKey: "s",
    kind: "countdown" as const,
    startedAt: 10_000,
    durationMs: 30_000,
    pausedAt: null,
    pausedTotalMs: 0,
    ...overrides,
  })

  it("elapsed is now − start − paused, negative during the lead-in", () => {
    expect(LEAD_IN_MS).toBe(3000)
    expect(timerElapsedMs(timer(), 8_000)).toBe(-2_000)
    expect(timerElapsedMs(timer(), 25_000)).toBe(15_000)
    expect(timerElapsedMs(timer({ pausedTotalMs: 4_000 }), 25_000)).toBe(11_000)
  })

  it("a paused timer stands still", () => {
    const paused = timer({ pausedAt: 20_000, pausedTotalMs: 1_000 })
    expect(timerElapsedMs(paused, 20_000)).toBe(9_000)
    expect(timerElapsedMs(paused, 99_000)).toBe(9_000)
    expect(timerRemainingMs(paused, 99_000)).toBe(21_000)
  })

  it("remaining: the whole duration during the lead-in, never below 0, null for a stopwatch", () => {
    expect(timerRemainingMs(timer(), 8_000)).toBe(30_000)
    expect(timerRemainingMs(timer(), 20_000)).toBe(20_000)
    expect(timerRemainingMs(timer(), 90_000)).toBe(0)
    expect(timerRemainingMs(timer({ kind: "stopwatch", durationMs: null }), 20_000)).toBeNull()
  })

  it("rest remaining never goes below 0", () => {
    expect(restRemainingMs({ endsAt: 5_000, total: 60 }, 2_000)).toBe(3_000)
    expect(restRemainingMs({ endsAt: 5_000, total: 60 }, 9_000)).toBe(0)
  })
})

// ── The payload ───────────────────────────────────────────────

describe("buildSessionPayload", () => {
  const values = (v: Partial<LiveSet["values"]>) => ({ ...emptySetValues(), ...v })

  it("sends only ticked sets, drops an exercise with none, and orders by index", () => {
    const skipped = exercise("skipped", [set("", { values: values({ reps: 5 }) })])
    const a = exercise(
      "a",
      [
        set("", { done: true, values: values({ reps: 10 }), target: { reps: 12 } }),
        set("", { done: false, values: values({ reps: 9 }) }),
        set("", { done: true, values: values({ reps: 8 }) }),
      ],
      { group: 3, notes: "  felt good  " }
    )
    const b = exercise("b", [set("left", { done: true, values: values({ seconds: 30 }) }), set("right", { done: true, values: values({ seconds: 31.5 }) })], {
      measure: "time",
      perSide: true,
    })
    const payload = buildSessionPayload(session([skipped, a, b]), Date.parse("2026-12-06T10:45:00Z"), {
      name: "Morning",
      durationSeconds: 2700.4,
      timeZone: "UTC",
    })
    expect(payload.exercises).toEqual([
      {
        exercise_id: "id-a",
        order: 0,
        group: 3,
        notes: "felt good",
        sets: [
          { order: 0, reps: 10, target: { reps: 12 } },
          { order: 1, reps: 8 },
        ],
      },
      {
        exercise_id: "id-b",
        order: 1,
        group: null,
        sets: [
          { order: 0, seconds: 30, side: "left" },
          { order: 1, seconds: 31.5, side: "right" },
        ],
      },
    ])
    expect(payload.duration_seconds).toBe(2700)
    expect(payload.started_at).toBe("2026-12-06T10:00:00.000Z")
    expect(payload.ended_at).toBe("2026-12-06T10:45:00.000Z")
  })

  it("never sends a side for a set of an exercise that isn't per-side, nor an empty target", () => {
    const a = exercise("a", [set("left", { done: true, values: values({ reps: 3 }), target: { reps: null } as never })])
    const payload = buildSessionPayload(session([a]), Date.now(), { name: "x", durationSeconds: 60, timeZone: "UTC" })
    expect(payload.exercises[0].sets[0]).toEqual({ order: 0, reps: 3 })
  })

  it("the local date is the training zone's day: an IST late-night start is the next day", () => {
    // 00:30 on 7 December in India is still 6 December in UTC.
    const s = session([], { startedAt: Date.parse("2026-12-06T19:00:00Z") })
    const ist = buildSessionPayload(s, Date.parse("2026-12-06T20:00:00Z"), {
      name: "Late",
      durationSeconds: 3600,
      timeZone: "Asia/Kolkata",
    })
    expect(ist.local_date).toBe("2026-12-07")
    expect(ist.timezone).toBe("Asia/Kolkata")
    const utc = buildSessionPayload(s, Date.parse("2026-12-06T20:00:00Z"), {
      name: "Late",
      durationSeconds: 3600,
      timeZone: "UTC",
    })
    expect(utc.local_date).toBe("2026-12-06")
  })

  it("client_id is the session's own; routine, sport and source carry over", () => {
    const s = session([], { clientId: "abc-123", routineId: "r-9", sportId: "football" })
    const payload = buildSessionPayload(s, Date.now(), { name: "x", durationSeconds: 10, timeZone: "UTC" })
    expect(payload.client_id).toBe("abc-123")
    expect(payload.routine_id).toBe("r-9")
    expect(payload.sport_id).toBe("football")
    expect(payload.source).toBe("live")
    expect(buildSessionPayload(s, Date.now(), { name: "x", durationSeconds: 10, timeZone: "UTC", source: "logged" }).source).toBe(
      "logged"
    )
  })

  it("a program day's session sends program_day_id; any other sends none", () => {
    const day = session([], { routineId: "r-1", programDayId: "day-2" })
    const payload = buildSessionPayload(day, Date.now(), { name: "x", durationSeconds: 10, timeZone: "UTC" })
    expect(payload.program_day_id).toBe("day-2")
    expect(payload.routine_id).toBe("r-1")

    const plain = buildSessionPayload(session([]), Date.now(), { name: "x", durationSeconds: 10, timeZone: "UTC" })
    expect("program_day_id" in plain).toBe(false)
  })

  it("the name is trimmed, falling back to the session's; duration is never negative", () => {
    const s = session([], { name: "Training session" })
    expect(buildSessionPayload(s, Date.now(), { name: "  Legs ", durationSeconds: 5, timeZone: "UTC" }).name).toBe("Legs")
    const blank = buildSessionPayload(s, Date.now(), { name: "   ", durationSeconds: -5, timeZone: "UTC" })
    expect(blank.name).toBe("Training session")
    expect(blank.duration_seconds).toBe(0)
  })

  it("feel and notes only when set", () => {
    const s = session([])
    const bare = buildSessionPayload(s, Date.now(), { name: "x", durationSeconds: 1, timeZone: "UTC", feel: null, notes: "  " })
    expect("feel" in bare).toBe(false)
    expect("notes" in bare).toBe(false)
    const full = buildSessionPayload(s, Date.now(), { name: "x", durationSeconds: 1, timeZone: "UTC", feel: 4, notes: " Good " })
    expect(full.feel).toBe(4)
    expect(full.notes).toBe("Good")
  })
})

// ── Auto-tick: typed but not ticked ──────────────────────────────
//
// Only ticked sets are saved, so a player who typed their reps and forgot the
// ✓ lost them. Leaving a field with a value in it now ticks the set, quietly
// (the store starts no rest), and clearing what was typed un-ticks it.

describe("autoTickSet", () => {
  it("ticks a set the player typed into, marking it auto-ticked", () => {
    const row = set("", { values: { ...emptySetValues(), reps: 12 } })

    const out = autoTickSet(exercise("a", [row]), row, null)

    expect(out).toMatchObject({ done: true, autoTicked: true, autoFilled: [] })
    expect(out?.values.reps).toBe(12)
  })

  it("leaves an untouched set alone", () => {
    const row = set("", { target: { reps: 10 } })

    expect(autoTickSet(exercise("a", [row]), row, null)).toBeNull()
  })

  it("leaves a set that is already done alone", () => {
    const row = set("", { done: true, values: { ...emptySetValues(), reps: 12 } })

    expect(autoTickSet(exercise("a", [row]), row, null)).toBeNull()
  })

  it("fills a missing required field from the target and remembers it filled it", () => {
    const row = set("", { values: { ...emptySetValues(), weight_kg: 40 }, target: { reps: 8 } })
    const ex = exercise("a", [row], { measure: "weight_reps" })

    const out = autoTickSet(ex, row, null)

    expect(out?.values).toMatchObject({ weight_kg: 40, reps: 8 })
    expect(out?.autoFilled).toEqual(["reps"])
  })

  it("does not tick when a required field has nothing to fill it", () => {
    const row = set("", { values: { ...emptySetValues(), weight_kg: 40 } })
    const ex = exercise("a", [row], { measure: "weight_reps" })

    expect(autoTickSet(ex, row, null)).toBeNull()
  })
})

describe("editSetValues", () => {
  it("clearing what the player typed un-ticks an auto-ticked set and takes back the fill", () => {
    const row = set("", { values: { ...emptySetValues(), weight_kg: 40 }, target: { reps: 8 } })
    const ticked = autoTickSet(exercise("a", [row], { measure: "weight_reps" }), row, null)!

    const out = editSetValues(ticked, { weight_kg: null })

    expect(out.done).toBe(false)
    expect(out.autoTicked).toBe(false)
    expect(out.values.weight_kg).toBeNull()
    expect(out.values.reps).toBeNull()
  })

  it("an edit that keeps a typed value keeps the tick", () => {
    const row = set("", { values: { ...emptySetValues(), reps: 12 } })
    const ticked = autoTickSet(exercise("a", [row]), row, null)!

    const out = editSetValues(ticked, { reps: 14 })

    expect(out.done).toBe(true)
    expect(out.values.reps).toBe(14)
  })

  it("typing over a filled field makes it the player's own", () => {
    const row = set("", { values: { ...emptySetValues(), weight_kg: 40 }, target: { reps: 8 } })
    const ticked = autoTickSet(exercise("a", [row], { measure: "weight_reps" }), row, null)!

    const owned = editSetValues(ticked, { reps: 9 })
    const out = editSetValues(owned, { weight_kg: null })

    // reps is now typed, so clearing weight_kg leaves the set ticked.
    expect(out.done).toBe(true)
    expect(out.values.reps).toBe(9)
  })

  it("never un-ticks a set ticked with the ✓", () => {
    const row = set("", { done: true, values: { ...emptySetValues(), reps: 12 } })

    const out = editSetValues(row, { reps: null })

    expect(out.done).toBe(true)
    expect(out.values.reps).toBeNull()
  })
})

describe("recordFieldVsPrevious", () => {
  const max = (field: string, bucket_field: string | null = null) => ({ field, best: "max", bucket_field })
  const min = (field: string, bucket_field: string | null = null) => ({ field, best: "min", bucket_field })
  const catalog = (...pb_metrics: ReturnType<typeof max>[]) => ({ pb_metrics }) as never

  it("marks a higher-is-better value that beats last time", () => {
    expect(recordFieldVsPrevious("reps", undefined, { reps: 12 }, { reps: 10 })).toBe("reps")
    expect(recordFieldVsPrevious("reps", catalog(max("reps")), { reps: 12 }, { reps: 10 })).toBe("reps")
    expect(recordFieldVsPrevious("distance", undefined, { distance_m: 5000 }, { distance_m: 4000 })).toBe("distance_m")
  })

  it("marks a lower-is-better time that beats last time, and never a zero", () => {
    const fastest = catalog(min("seconds"))
    expect(recordFieldVsPrevious("time_to_complete", fastest, { seconds: 50 }, { seconds: 60 })).toBe("seconds")
    expect(recordFieldVsPrevious("time_to_complete", fastest, { seconds: 70 }, { seconds: 60 })).toBeNull()
    expect(recordFieldVsPrevious("time_to_complete", fastest, { seconds: 0 }, { seconds: 60 })).toBeNull()
  })

  it("marks nothing for the same value: equal is not better", () => {
    expect(recordFieldVsPrevious("reps", undefined, { reps: 10 }, { reps: 10 })).toBeNull()
    expect(recordFieldVsPrevious("time_to_complete", catalog(min("seconds")), { seconds: 60 }, { seconds: 60 })).toBeNull()
    // Float noise from rounding is not a gain either.
    expect(recordFieldVsPrevious("reps", undefined, { reps: 10.0000000001 }, { reps: 10 })).toBeNull()
  })

  it("marks nothing with no previous set, or a value missing on either side", () => {
    expect(recordFieldVsPrevious("reps", undefined, { reps: 12 }, null)).toBeNull()
    expect(recordFieldVsPrevious("reps", undefined, { reps: 12 }, undefined)).toBeNull()
    expect(recordFieldVsPrevious("reps", undefined, { reps: null }, { reps: 10 })).toBeNull()
    expect(recordFieldVsPrevious("reps", undefined, { reps: 12 }, { reps: null })).toBeNull()
  })

  it("guesses no direction for a time without the catalog", () => {
    expect(recordFieldVsPrevious("time", undefined, { seconds: 90 }, { seconds: 60 })).toBeNull()
  })

  it("marks the reps box when weight × reps beats last time on volume alone", () => {
    const lifts = catalog(max("weight_kg"), max("volume_kg"))
    expect(recordFieldVsPrevious("weight_reps", lifts, { weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 8 })).toBe("reps")
    expect(recordFieldVsPrevious("weight_reps", lifts, { weight_kg: 70, reps: 5 }, { weight_kg: 60, reps: 5 })).toBe("weight_kg")
    expect(recordFieldVsPrevious("weight_reps", lifts, { weight_kg: 50, reps: 8 }, { weight_kg: 60, reps: 8 })).toBeNull()
  })

  it("compares only within the same bucket", () => {
    const fastestPerDistance = catalog(min("seconds", "distance_m"))
    expect(
      recordFieldVsPrevious("distance_time", fastestPerDistance, { distance_m: 400, seconds: 70 }, { distance_m: 400, seconds: 75 })
    ).toBe("seconds")
    expect(
      recordFieldVsPrevious("distance_time", fastestPerDistance, { distance_m: 800, seconds: 70 }, { distance_m: 400, seconds: 75 })
    ).toBeNull()
  })
})
