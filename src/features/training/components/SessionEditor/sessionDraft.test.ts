/**
 * The session editor's rules, pure. They mirror the server's (session_service):
 * the date window, the duration (and, on an edit, the session's own span), a
 * logged start that isn't in the future, the catalog ranges per set, and the
 * one that bites: a deleted exercise can't be sent again, so an edit that
 * leaves the exercises alone doesn't send them at all. Error keys are the
 * server's own paths, so a refusal lands on its row.
 */

import { describe, expect, it } from "vitest"

import type { Catalog, ExerciseItem, RoutineDetail, SessionDetail } from "../../types"
import {
    EDITOR_LIMITS,
    TIME_SLOTS,
    addSetTo,
    clockIn,
    draftFromRoutine,
    draftFromSession,
    draftToLogPayload,
    draftToPatch,
    durationOf,
    earliestDate,
    emptyDraft,
    exerciseFromPick,
    firstErrorKey,
    setLabels,
    setRoomError,
    slotLabel,
    toSlot,
    validateSessionDraft,
    type EditorExercise,
    type SessionDraft,
    type ValidateContext,
} from "./sessionDraft"

const KG = { units_weight: "kg", units_distance: "metric" } as const
const LB = { units_weight: "lb", units_distance: "metric" } as const
const IST = "Asia/Kolkata"
const TODAY = "2026-12-06"
// 2026-12-06 20:00 in India.
const NOW = Date.parse("2026-12-06T14:30:00Z")

const catalog = {
    measures: [
        {
            key: "reps",
            label: "Reps",
            fields: [{ key: "reps", label: "Reps", unit: "", decimals: 0, min: 1, max: 500 }],
            optional_fields: [],
            targets: [],
            primary: "reps",
            pb_metrics: [],
        },
        {
            key: "weight_reps",
            label: "Weight × reps",
            fields: [
                { key: "weight_kg", label: "Weight", unit: "kg", decimals: 2, min: 0, max: 500 },
                { key: "reps", label: "Reps", unit: "", decimals: 0, min: 1, max: 100 },
            ],
            optional_fields: [],
            targets: [],
            primary: "weight_kg",
            pb_metrics: [],
        },
        {
            key: "made_attempts",
            label: "Made / attempts",
            fields: [
                { key: "made", label: "Made", unit: "", decimals: 0, min: 0, max: 100 },
                { key: "attempts", label: "Attempts", unit: "", decimals: 0, min: 1, max: 100 },
            ],
            optional_fields: [],
            targets: [],
            primary: "made",
            pb_metrics: [],
        },
    ],
} as unknown as Catalog

const exercise = (overrides: Partial<EditorExercise> = {}): EditorExercise => ({
    key: "e1",
    exerciseId: "ex-1",
    name: "Push-ups",
    measure: "reps",
    perSide: false,
    categoryKey: "strength",
    available: true,
    group: null,
    notes: "",
    sets: [{ key: "s1", side: "", values: { reps: "12" }, target: null }],
    ...overrides,
})

const draft = (overrides: Partial<SessionDraft> = {}): SessionDraft => ({
    date: TODAY,
    time: "18:00",
    hours: "1",
    minutes: "0",
    name: "Training",
    feel: null,
    notes: "",
    routineId: null,
    sportId: null,
    exercises: [exercise()],
    ...overrides,
})

const logContext: ValidateContext = { mode: "log", catalog, units: KG, today: TODAY, timeZone: IST, now: NOW }

describe("time slots", () => {
    it("are every 15 minutes of the day", () => {
        expect(TIME_SLOTS).toHaveLength(96)
        expect(TIME_SLOTS[0]).toBe("00:00")
        expect(TIME_SLOTS[1]).toBe("00:15")
        expect(TIME_SLOTS[95]).toBe("23:45")
    })

    it.each([
        ["00:00", "12:00 am"],
        ["09:15", "9:15 am"],
        ["12:30", "12:30 pm"],
        ["18:45", "6:45 pm"],
    ])("labels %s as %s", (slot, label) => {
        expect(slotLabel(slot)).toBe(label)
    })

    it("rounds down to the slot", () => {
        expect(toSlot("18:44")).toBe("18:30")
        expect(toSlot("07:05")).toBe("07:00")
    })

    it("reads a clock in a zone", () => {
        expect(clockIn(IST, NOW)).toBe("20:00")
        expect(clockIn("Europe/London", NOW)).toBe("14:30")
    })
})

describe("emptyDraft", () => {
    it("is a session that ended about now: an hour long, started an hour ago, today", () => {
        const fresh = emptyDraft({ today: TODAY, timeZone: IST, now: NOW })
        expect(fresh.date).toBe(TODAY)
        expect(fresh.time).toBe("19:00")
        expect(durationOf(fresh)).toBe(3600)
        expect(fresh.name).toBe("Training")
        expect(fresh.exercises).toEqual([])
    })

    it("starts at midnight rather than yesterday just after midnight", () => {
        // 00:20 in India: an hour back is yesterday.
        const fresh = emptyDraft({ today: TODAY, timeZone: IST, now: Date.parse("2026-12-05T18:50:00Z") })
        expect(fresh.time).toBe("00:00")
    })
})

describe("building", () => {
    const session = {
        id: "s1",
        name: "Finishing",
        local_date: "2026-12-01",
        started_at: "2026-12-01T12:40:00Z",
        ended_at: "2026-12-01T13:40:00Z",
        duration_seconds: 2700,
        timezone: IST,
        notes: "Felt sharp",
        feel: 4,
        routine_id: "r1",
        sport_id: "football",
        exercises: [
            {
                id: "se1",
                exercise: { id: "ex-2", name: "Bench", measure: "weight_reps", per_side: false, category_key: "strength", thumb_url: null, is_custom: false, available: true },
                name: "Bench press",
                measure: "weight_reps",
                per_side: false,
                order: 0,
                group: null,
                notes: "",
                sets: [{ id: "x", order: 0, side: "", target: { reps: 8 }, pb_metrics: [], reps: 8, weight_kg: 45.36, seconds: null, count: null, distance_m: null, made: null, attempts: null, rounds: null }],
            },
        ],
    } as unknown as SessionDetail

    it("takes a saved session as it is, values in the player's units", () => {
        const fromSession = draftFromSession(session, LB)
        expect(fromSession.date).toBe("2026-12-01")
        expect(fromSession.time).toBe("18:00") // 12:40Z is 18:10 in India, down to the slot
        expect(fromSession.hours).toBe("0")
        expect(fromSession.minutes).toBe("45")
        expect(fromSession.feel).toBe(4)
        expect(fromSession.exercises[0].name).toBe("Bench press")
        expect(fromSession.exercises[0].sets[0].values).toEqual({ reps: "8", weight_kg: "100" })
        expect(fromSession.exercises[0].sets[0].target).toEqual({ reps: 8 })
    })

    it("takes a picked exercise with its default sets, empty, targets kept as placeholders", () => {
        const item = { id: "ex-3", name: "Toe taps", measure: "reps", per_side: true, category: { key: "ball_mastery" }, defaults: { sets: 2, reps: 30 } } as unknown as ExerciseItem
        const picked = exerciseFromPick(item)
        expect(picked.sets.map((set) => set.side)).toEqual(["left", "right", "left", "right"])
        expect(picked.sets.every((set) => Object.keys(set.values).length === 0)).toBe(true)
        expect(picked.sets[0].target).toEqual({ reps: 30 })
    })

    it("takes a routine's available items, its name and its sport", () => {
        const routine = {
            id: "r9",
            name: "Weak foot",
            sport_ids: ["football"],
            items: [
                { exercise: { id: "a", name: "A", measure: "reps", per_side: false, category_key: "", available: true }, sets: 3, group: 1, reps: 10 },
                { exercise: { id: "b", name: "B", measure: "reps", per_side: false, category_key: "", available: false }, sets: 3, group: null },
            ],
        } as unknown as RoutineDetail
        const next = draftFromRoutine(draft({ exercises: [] }), routine)
        expect(next.name).toBe("Weak foot")
        expect(next.routineId).toBe("r9")
        expect(next.sportId).toBe("football")
        expect(next.exercises).toHaveLength(1)
        expect(next.exercises[0].sets).toHaveLength(3)
        expect(next.exercises[0].group).toBe(1)
    })

    it("adds a pair for a per-side drill and carries the last target", () => {
        const perSide = exercise({ perSide: true, sets: [{ key: "a", side: "left", values: {}, target: { reps: 5 } }, { key: "b", side: "right", values: {}, target: { reps: 5 } }] })
        const more = addSetTo(perSide)
        expect(more.sets.map((set) => set.side)).toEqual(["left", "right", "left", "right"])
        expect(more.sets[3].target).toEqual({ reps: 5 })
    })

    it("refuses a set past the limits", () => {
        const full = exercise({ sets: Array.from({ length: EDITOR_LIMITS.setsPerExercise }, (_, i) => ({ key: `s${i}`, side: "" as const, values: {}, target: null })) })
        expect(setRoomError([full], full)).toBe(`Up to ${EDITOR_LIMITS.setsPerExercise} sets per exercise.`)
        expect(setRoomError([exercise()], exercise())).toBeNull()
    })

    it("offers dates back 365 days", () => {
        expect(earliestDate(TODAY)).toBe("2025-12-06")
    })
})

describe("validateSessionDraft", () => {
    it("passes a good logged session", () => {
        expect(validateSessionDraft(draft(), logContext)).toEqual({})
    })

    it("refuses a date after today or older than a year", () => {
        expect(validateSessionDraft(draft({ date: "2026-12-07" }), logContext).local_date).toBe("That's after today.")
        expect(validateSessionDraft(draft({ date: "2025-12-05" }), logContext).local_date).toBe("Choose a date within the last year.")
        expect(validateSessionDraft(draft({ date: "" }), logContext).local_date).toBe("Choose a date.")
    })

    it("refuses a logged start later than now, with the server's grace", () => {
        expect(validateSessionDraft(draft({ time: "20:00" }), logContext).started_at).toBeUndefined()
        expect(validateSessionDraft(draft({ time: "20:15" }), logContext).started_at).toBe("That's later than now.")
    })

    it("checks the duration", () => {
        expect(validateSessionDraft(draft({ hours: "0", minutes: "0" }), logContext).duration_seconds).toBe("Enter how long you trained.")
        expect(validateSessionDraft(draft({ hours: "13", minutes: "0" }), logContext).duration_seconds).toBe("At most 12 hours.")
    })

    it("lets an edit make a session longer than it first ran", () => {
        // The server now sets ended_at = start + duration on an edit. Started
        // at 17:00 with "now" 20:00 (India), so 2h 30m still ends in the past.
        const context: ValidateContext = { ...logContext, mode: "edit", exercisesChanged: false }
        expect(validateSessionDraft(draft({ time: "17:00", hours: "1", minutes: "0" }), context)).toEqual({})
        expect(validateSessionDraft(draft({ time: "17:00", hours: "2", minutes: "30" }), context)).toEqual({})
    })

    it("refuses a duration that would end later than now, past the server's five-minute grace", () => {
        const context: ValidateContext = { ...logContext, mode: "edit", exercisesChanged: false }
        // 18:00 + 2h 30m is 20:30 in India, half an hour after now.
        expect(validateSessionDraft(draft({ hours: "2", minutes: "30" }), context).duration_seconds).toBe(
            "That ends later than now."
        )
        // 18:00 + 2h 5m ends inside the grace; + 2h 10m does not.
        expect(validateSessionDraft(draft({ hours: "2", minutes: "5" }), context).duration_seconds).toBeUndefined()
        expect(validateSessionDraft(draft({ hours: "2", minutes: "10" }), context).duration_seconds).toBe(
            "That ends later than now."
        )
        // Logging a new one follows the same rule.
        expect(validateSessionDraft(draft({ hours: "2", minutes: "30" }), logContext).duration_seconds).toBe(
            "That ends later than now."
        )
    })

    it("refuses a start moved later than now on an edit, in the session's zone", () => {
        const context: ValidateContext = { ...logContext, mode: "edit", exercisesChanged: false }
        // 20:00 in India is now; 20:15 is past the five-minute grace.
        expect(validateSessionDraft(draft({ time: "20:15" }), context).started_at).toBe("That's later than now.")
        expect(validateSessionDraft(draft({ time: "20:00" }), context).started_at).toBeUndefined()
        // The same wall clock in London is still hours away from now (14:30 there).
        expect(validateSessionDraft(draft({ time: "18:00" }), { ...context, timeZone: "Europe/London" }).started_at).toBe(
            "That's later than now."
        )
    })

    it("needs an exercise and a set", () => {
        expect(validateSessionDraft(draft({ exercises: [] }), logContext).exercises).toBe("Add at least one exercise.")
        expect(validateSessionDraft(draft({ exercises: [exercise({ sets: [] })] }), logContext)["exercises[0].sets"]).toBe("Add at least one set.")
    })

    it("checks every value against the catalog, keyed like the server", () => {
        const errors = validateSessionDraft(
            draft({
                exercises: [
                    exercise(),
                    exercise({
                        key: "e2",
                        measure: "weight_reps",
                        sets: [
                            { key: "a", side: "", values: { weight_kg: "60", reps: "" }, target: null },
                            { key: "b", side: "", values: { weight_kg: "-1", reps: "2.5" }, target: null },
                        ],
                    }),
                ],
            }),
            logContext
        )
        expect(errors["exercises[1].sets[0].reps"]).toBe("Required")
        expect(errors["exercises[1].sets[1].weight_kg"]).toBe("Can't be negative")
        expect(errors["exercises[1].sets[1].reps"]).toBe("Whole numbers only")
        expect(errors["exercises[0].sets[0].reps"]).toBeUndefined()
    })

    it("refuses more made than attempts", () => {
        const errors = validateSessionDraft(
            draft({ exercises: [exercise({ measure: "made_attempts", sets: [{ key: "a", side: "", values: { made: "8", attempts: "5" }, target: null }] })] }),
            logContext
        )
        expect(errors["exercises[0].sets[0].made"]).toBe("Can't be more than the attempts.")
    })

    it("asks to remove a deleted exercise before the exercises can change", () => {
        const removed = draft({ exercises: [exercise({ available: false })] })
        expect(validateSessionDraft(removed, logContext)["exercises[0].exercise_id"]).toMatch(/was deleted/)
    })

    it("leaves the exercises alone on an edit that didn't touch them", () => {
        const removed = draft({ exercises: [exercise({ available: false, sets: [] })] })
        const context: ValidateContext = { ...logContext, mode: "edit", exercisesChanged: false }
        expect(validateSessionDraft(removed, context)).toEqual({})
    })
})

describe("firstErrorKey", () => {
    it("goes top to bottom: the form, then rows in order", () => {
        expect(firstErrorKey({ "exercises[1].sets[0].reps": "x", name: "y" })).toBe("name")
        expect(
            firstErrorKey({ "exercises[2].sets[0].reps": "x", "exercises[0].sets[3].reps": "y", "exercises[0].sets[1].reps": "z" })
        ).toBe("exercises[0].sets[1].reps")
        expect(firstErrorKey({})).toBeNull()
    })
})

describe("payloads", () => {
    const withBench = draft({
        exercises: [
            exercise({
                measure: "weight_reps",
                sets: [{ key: "a", side: "", values: { weight_kg: "100", reps: "8" }, target: { reps: 8 } }],
                notes: "  slow down  ",
            }),
        ],
    })

    it("sends the edit, and the exercises only when they changed", () => {
        const untouched = draftToPatch(withBench, { catalog, units: LB, exercisesChanged: false })
        expect(untouched).toEqual({ name: "Training", notes: "", feel: null, local_date: TODAY, duration_seconds: 3600 })

        const changed = draftToPatch(withBench, { catalog, units: LB, exercisesChanged: true })
        expect(changed.exercises).toEqual([
            {
                exercise_id: "ex-1",
                order: 0,
                group: null,
                notes: "slow down",
                sets: [{ order: 0, weight_kg: 45.36, reps: 8, target: { reps: 8 } }],
            },
        ])
    })

    it("names an unnamed session Training", () => {
        expect(draftToPatch(draft({ name: "   " }), { catalog, units: KG, exercisesChanged: false }).name).toBe("Training")
    })

    describe("the start on an edit", () => {
        const seed = draft({ date: "2026-12-01", time: "18:00", hours: "0", minutes: "45" })

        it("sends the longer duration, and no start when the date and time weren't touched", () => {
            const patch = draftToPatch({ ...seed, hours: "1", minutes: "0" }, { catalog, units: KG, exercisesChanged: false, seed, timeZone: IST })
            expect(patch.duration_seconds).toBe(3600)
            expect(patch.local_date).toBe("2026-12-01")
            expect("started_at" in patch).toBe(false)
        })

        it("sends the new start, in the session's own zone, when the time changes", () => {
            const patch = draftToPatch({ ...seed, time: "17:30" }, { catalog, units: KG, exercisesChanged: false, seed, timeZone: IST })
            expect(patch.started_at).toBe("2026-12-01T12:00:00.000Z")
            const london = draftToPatch({ ...seed, time: "17:30" }, { catalog, units: KG, exercisesChanged: false, seed, timeZone: "Europe/London" })
            expect(london.started_at).toBe("2026-12-01T17:30:00.000Z")
        })

        it("sends the new start when only the date changes", () => {
            const patch = draftToPatch({ ...seed, date: "2026-11-30" }, { catalog, units: KG, exercisesChanged: false, seed, timeZone: IST })
            expect(patch.started_at).toBe("2026-11-30T12:30:00.000Z")
            expect(patch.local_date).toBe("2026-11-30")
        })

        it("never sends a start without the seed to compare with", () => {
            expect("started_at" in draftToPatch({ ...seed, time: "17:30" }, { catalog, units: KG, exercisesChanged: false })).toBe(false)
        })
    })

    it("logs a past session: the start in the training zone, the end from the duration", () => {
        const payload = draftToLogPayload(draft({ date: "2026-12-01", time: "18:30", hours: "0", minutes: "45", feel: 3, notes: " ok " }), {
            catalog,
            units: KG,
            timeZone: IST,
            clientId: "client-1",
        })
        expect(payload).toMatchObject({
            client_id: "client-1",
            source: "logged",
            started_at: "2026-12-01T13:00:00.000Z",
            ended_at: "2026-12-01T13:45:00.000Z",
            duration_seconds: 2700,
            local_date: "2026-12-01",
            timezone: IST,
            feel: 3,
            notes: "ok",
        })
        expect(payload.exercises[0].sets).toEqual([{ order: 0, reps: 12 }])
    })

    it("sends side only for a per-side drill", () => {
        const payload = draftToLogPayload(
            draft({
                exercises: [
                    exercise({
                        perSide: true,
                        sets: [
                            { key: "a", side: "left", values: { reps: "10" }, target: null },
                            { key: "b", side: "right", values: { reps: "9" }, target: null },
                        ],
                    }),
                ],
            }),
            { catalog, units: KG, timeZone: IST, clientId: "c" }
        )
        expect(payload.exercises[0].sets).toEqual([
            { order: 0, reps: 10, side: "left" },
            { order: 1, reps: 9, side: "right" },
        ])
    })

    it("mints a new client id for every log", () => {
        const a = draftToLogPayload(draft(), { catalog, units: KG, timeZone: IST })
        const b = draftToLogPayload(draft(), { catalog, units: KG, timeZone: IST })
        expect(a.client_id).toBeTruthy()
        expect(a.client_id).not.toBe(b.client_id)
    })

    it("drops feel and notes when there are none", () => {
        const payload = draftToLogPayload(draft(), { catalog, units: KG, timeZone: IST, clientId: "c" })
        expect("feel" in payload).toBe(false)
        expect("notes" in payload).toBe(false)
    })
})

describe("setLabels", () => {
    it("numbers plain sets one by one", () => {
        expect(setLabels([{ side: "" }, { side: "" }, { side: "" }], false)).toEqual([
            { label: "1", name: "Set 1" },
            { label: "2", name: "Set 2" },
            { label: "3", name: "Set 3" },
        ])
    })

    it("gives a left and right pair one number, like the live screen", () => {
        expect(setLabels([{ side: "left" }, { side: "right" }, { side: "left" }, { side: "right" }], true)).toEqual([
            { label: "1L", name: "Set 1, left" },
            { label: "1R", name: "Set 1, right" },
            { label: "2L", name: "Set 2, left" },
            { label: "2R", name: "Set 2, right" },
        ])
    })

    it("is empty for no sets", () => {
        expect(setLabels([], true)).toEqual([])
    })
})
