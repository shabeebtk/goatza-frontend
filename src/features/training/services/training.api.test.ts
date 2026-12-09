/**
 * Training API. What this pins: every call goes out as the PERSON
 * (`actor: { type: "user" }`) whatever the account switcher says, every write
 * carries the 30 s write timeout (the client has none of its own), paths have
 * no trailing slash, answers are read from `res.data.data` through the
 * schemas, a profile summary's 404 is null while other errors still throw,
 * and the exercise list's query leaves empty filters out.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

import { fetchMyStreakApi } from "./streaks.api"
import {
    copyRoutineApi,
    createExerciseApi,
    createRoutineApi,
    deleteExerciseApi,
    deleteRoutineApi,
    deleteSessionApi,
    exerciseParams,
    fetchExerciseApi,
    fetchExerciseHistoryApi,
    fetchExercisesApi,
    fetchPrefillApi,
    fetchRoutinesApi,
    fetchSessionApi,
    fetchSessionsApi,
    fetchTrainingCalendarApi,
    fetchTrainingCatalogApi,
    fetchTrainingSettingsApi,
    fetchTrainingSummaryApi,
    saveSessionApi,
    TRAINING_WRITE_TIMEOUT_MS,
    updateRoutineApi,
    updateSessionApi,
    updateTrainingSettingsApi,
} from "./training.api"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post, patch: mocks.patch } }))

const AS_PERSON = { actor: { type: "user" } }
const WRITE = { actor: { type: "user" }, timeout: 30_000 }

const ok = (data: unknown) => ({ data: { data } })

const streak = {
    current_weeks: 2,
    week: { start: "2026-11-30", days: [] },
}

const routine = { id: "r-1", name: "Ball work", items: [] }

const session = {
    id: "s-1",
    name: "Ball work",
    local_date: "2026-12-01",
    started_at: "2026-12-01T12:00:00Z",
    ended_at: "2026-12-01T12:40:00Z",
    exercises: [],
}

const exercise = { id: "ex-1", name: "Toe taps", category: { key: "ball" }, measure: "count" }

beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.patch.mockReset()
})

describe("reads are made as the person", () => {
    it("catalog: GET /training/catalog as the person, parsed from res.data.data", async () => {
        mocks.get.mockResolvedValue(ok({ limits: { routines: {}, history_days: null }, pro: {} }))
        const catalog = await fetchTrainingCatalogApi()
        expect(mocks.get).toHaveBeenCalledWith("/training/catalog", AS_PERSON)
        expect(catalog.session_minutes).toEqual([15, 30, 45, 60, 90])
        expect(catalog.limits.routines.ceiling).toBe(200)
    })

    it("settings, exercise, session reads use the person and no timeout", async () => {
        mocks.get.mockResolvedValueOnce(ok({}))
        await fetchTrainingSettingsApi()
        mocks.get.mockResolvedValueOnce(ok(exercise))
        await fetchExerciseApi("ex-1")
        mocks.get.mockResolvedValueOnce(ok({ locked: true, id: "s-1", name: "x", local_date: "2025-01-01" }))
        const read = await fetchSessionApi("s-1")

        expect(mocks.get.mock.calls).toEqual([
            ["/training/settings", AS_PERSON],
            ["/training/exercises/ex-1", AS_PERSON],
            ["/training/sessions/s-1", AS_PERSON],
        ])
        expect(read).toEqual({ locked: true, id: "s-1", name: "x", local_date: "2025-01-01" })
    })

    it("lists pass their params alongside the actor", async () => {
        mocks.get.mockResolvedValue(ok({ results: [], next_cursor: null, history_limit: { days: null } }))
        await fetchSessionsApi("c2")
        await fetchSessionsApi()
        await fetchExerciseHistoryApi("ex-1", "c3")
        expect(mocks.get.mock.calls[0]).toEqual(["/training/sessions", { ...AS_PERSON, params: { cursor: "c2" } }])
        expect(mocks.get.mock.calls[1]).toEqual(["/training/sessions", { ...AS_PERSON, params: {} }])
        expect(mocks.get.mock.calls[2]).toEqual([
            "/training/exercises/ex-1/history",
            { ...AS_PERSON, params: { cursor: "c3" } },
        ])

        mocks.get.mockResolvedValue(ok({ results: [] }))
        await fetchRoutinesApi("official", "football")
        await fetchRoutinesApi("mine")
        expect(mocks.get.mock.calls[3]).toEqual([
            "/training/routines",
            { ...AS_PERSON, params: { scope: "official", sport_id: "football" } },
        ])
        expect(mocks.get.mock.calls[4]).toEqual(["/training/routines", { ...AS_PERSON, params: { scope: "mine" } }])

        mocks.get.mockResolvedValue(ok({ items: {} }))
        await fetchPrefillApi(["a", "b"])
        expect(mocks.get.mock.calls[5]).toEqual(["/training/prefill", { ...AS_PERSON, params: { exercise_ids: "a,b" } }])

        mocks.get.mockResolvedValue(ok({ month: "2026-12", days: [] }))
        await fetchTrainingCalendarApi("2026-12")
        expect(mocks.get.mock.calls[6]).toEqual(["/training/calendar", { ...AS_PERSON, params: { month: "2026-12" } }])
    })

    it("the exercise list sends the built query", async () => {
        mocks.get.mockResolvedValue(ok({ results: [exercise], next_cursor: "n" }))
        const page = await fetchExercisesApi({ category: "ball", q: " toe " }, "c1")
        expect(mocks.get).toHaveBeenCalledWith("/training/exercises", {
            ...AS_PERSON,
            params: { category: "ball", q: "toe", cursor: "c1" },
        })
        expect(page.next_cursor).toBe("n")
        expect(page.results[0].defaults.sets).toBe(3)
    })

    it("the streak is read as the person too", async () => {
        mocks.get.mockResolvedValue(ok(streak))
        const result = await fetchMyStreakApi()
        expect(mocks.get).toHaveBeenCalledWith("/streaks/me", AS_PERSON)
        expect(result.current_weeks).toBe(2)
        expect(result.week.goal).toBe(3)
    })

    it("a payload that does not fit the schema throws", async () => {
        mocks.get.mockResolvedValue(ok({ not: "an exercise" }))
        await expect(fetchExerciseApi("ex-1")).rejects.toThrow()
    })
})

describe("writes carry the write timeout", () => {
    it("the timeout is 30 s", () => {
        expect(TRAINING_WRITE_TIMEOUT_MS).toBe(30_000)
    })

    it("settings PATCH", async () => {
        mocks.patch.mockResolvedValue(ok({ weekly_goal: 4 }))
        const settings = await updateTrainingSettingsApi({ weekly_goal: 4 })
        expect(mocks.patch).toHaveBeenCalledWith("/training/settings", { weekly_goal: 4 }, WRITE)
        expect(settings.weekly_goal).toBe(4)
    })

    it("exercise create and delete", async () => {
        mocks.post.mockResolvedValue(ok(exercise))
        const body = { name: "Toe taps", category: "ball", measure: "count", per_side: false }
        await createExerciseApi(body)
        await deleteExerciseApi("ex-1")
        expect(mocks.post.mock.calls[0]).toEqual(["/training/exercises", body, WRITE])
        expect(mocks.post.mock.calls[1]).toEqual(["/training/exercises/ex-1/delete", {}, WRITE])
    })

    it("routine create, update, copy and delete", async () => {
        mocks.post.mockResolvedValue(ok(routine))
        mocks.patch.mockResolvedValue(ok(routine))
        await createRoutineApi({ name: "Ball work", items: [] })
        await updateRoutineApi("r-1", { items: [] })
        await copyRoutineApi("r-1")
        await deleteRoutineApi("r-1")
        expect(mocks.post.mock.calls[0]).toEqual(["/training/routines", { name: "Ball work", items: [] }, WRITE])
        expect(mocks.patch).toHaveBeenCalledWith("/training/routines/r-1", { items: [] }, WRITE)
        expect(mocks.post.mock.calls[1]).toEqual(["/training/routines/r-1/copy", {}, WRITE])
        expect(mocks.post.mock.calls[2]).toEqual(["/training/routines/r-1/delete", {}, WRITE])
    })

    it("session save, update and delete", async () => {
        mocks.post.mockResolvedValueOnce(ok({ session, new_pbs: "x", streak }))
        const saved = await saveSessionApi({ client_id: "c-1" } as never)
        expect(mocks.post.mock.calls[0]).toEqual(["/training/sessions", { client_id: "c-1" }, WRITE])
        expect(saved.new_pbs).toEqual([])

        mocks.patch.mockResolvedValue(ok({ session, streak }))
        await updateSessionApi("s-1", { name: "New" })
        expect(mocks.patch).toHaveBeenCalledWith("/training/sessions/s-1", { name: "New" }, WRITE)

        mocks.post.mockResolvedValueOnce(ok({ deleted: true, streak }))
        const deleted = await deleteSessionApi("s-1")
        expect(mocks.post.mock.calls[1]).toEqual(["/training/sessions/s-1/delete", {}, WRITE])
        expect(deleted.streak.current_weeks).toBe(2)
    })
})

describe("fetchTrainingSummaryApi", () => {
    it("reads somebody's summary as the person, username encoded", async () => {
        mocks.get.mockResolvedValue(ok({ username: "a b" }))
        const summary = await fetchTrainingSummaryApi("a b")
        expect(mocks.get).toHaveBeenCalledWith("/training/summary/a%20b", AS_PERSON)
        expect(summary?.shown).toBe(true)
    })

    it("a 404 is null", async () => {
        mocks.get.mockRejectedValue({ response: { status: 404 } })
        await expect(fetchTrainingSummaryApi("ghost")).resolves.toBeNull()
    })

    it("any other error is thrown", async () => {
        const error = { response: { status: 500 } }
        mocks.get.mockRejectedValue(error)
        await expect(fetchTrainingSummaryApi("sam")).rejects.toBe(error)

        const offline = new Error("Network Error")
        mocks.get.mockRejectedValue(offline)
        await expect(fetchTrainingSummaryApi("sam")).rejects.toBe(offline)
    })
})

describe("exerciseParams", () => {
    it("leaves empty values out", () => {
        expect(exerciseParams({})).toEqual({})
        expect(exerciseParams({ q: "   ", equipment: [], mine: false, fits: false }, null)).toEqual({})
    })

    it("builds every filter", () => {
        expect(
            exerciseParams(
                {
                    sport_id: "football",
                    category: "ball",
                    level: "beginner",
                    space: "small",
                    measure: "reps",
                    equipment: ["ball", "cones"],
                    q: "  juggle ",
                    mine: true,
                    fits: true,
                },
                "abc"
            )
        ).toEqual({
            sport_id: "football",
            category: "ball",
            level: "beginner",
            space: "small",
            measure: "reps",
            equipment: "ball,cones",
            q: "juggle",
            mine: "1",
            fits: "1",
            cursor: "abc",
        })
    })
})
