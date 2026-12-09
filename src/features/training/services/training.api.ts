/**
 * Training API (backend: /training/).
 *
 * Uses the shared axios instance, so every call carries the JWT. Responses are
 * unwrapped from the standard envelope (`res.data.data`) and parsed through the
 * feature schemas in ../types.
 *
 * ACTOR MATTERS. Training belongs to a PERSON: the server answers an
 * organization actor with 403 `switch_to_personal` and a coach or scout with
 * `players_only`. So every call is made as the person
 * (`{ actor: { type: "user" } }`), whatever the AccountSwitcher says. The only
 * call about somebody else is `fetchTrainingSummaryApi(username)`, and that
 * one is still asked as the person who is looking.
 *
 * Values are always kg, metres and seconds, both ways (see units.ts).
 *
 * Writes carry `TRAINING_WRITE_TIMEOUT_MS`: the api client has no timeout of
 * its own, so a request the phone lost (screen locked, Wi-Fi to mobile data)
 * would otherwise hold a "Saving…" button for ever.
 *
 * NOTE ON PATHS: none of these end in a slash. In production the client talks
 * to /api/<path> and Vercel rewrites it; a trailing slash 308s to the
 * slash-less form, Django APPEND_SLASHes back with a path-only Location, and
 * the browser resolves that against the frontend origin — the /api prefix is
 * gone and the call lands on the Next.js 404 page.
 */

import api from "@/core/api/axios"
import {
    bestsSchema,
    calendarSchema,
    catalogSchema,
    exerciseDetailSchema,
    exerciseHistorySchema,
    exercisePageSchema,
    exerciseProgressSchema,
    homeSchema,
    prefillSchema,
    programAnswerSchema,
    programDetailSchema,
    programListSchema,
    programSkippedSchema,
    routineDetailSchema,
    routineListSchema,
    sessionDeletedSchema,
    sessionPageSchema,
    sessionPatchedSchema,
    sessionReadSchema,
    sessionSavedSchema,
    settingsSchema,
    summarySchema,
    weeklyProgressSchema,
    type Catalog,
    type CustomExercisePayload,
    type ExerciseDetail,
    type ExerciseFilters,
    type ExerciseHistory,
    type ExercisePage,
    type ExerciseProgress,
    type Prefill,
    type ProgramDetail,
    type ProgramItem,
    type ProgramSkipped,
    type ProgressDays,
    type ProgressWeeks,
    type RoutineDetail,
    type RoutineItem,
    type RoutinePayload,
    type SessionPage,
    type SessionPatched,
    type SessionPatchPayload,
    type SessionPayload,
    type SessionRead,
    type SessionSaved,
    type Streak,
    type TrainingBests,
    type TrainingCalendar,
    type TrainingHome,
    type TrainingSettings,
    type TrainingSettingsPatch,
    type TrainingSummary,
    type WeeklyProgress,
} from "../types"

const BASE = "/training"

/** Every training call is made as the person, never as an org. */
const AS_PERSON = { actor: { type: "user" as const } }

export const TRAINING_WRITE_TIMEOUT_MS = 30_000

const WRITE = { ...AS_PERSON, timeout: TRAINING_WRITE_TIMEOUT_MS }

// ── Catalog, home, settings ───────────────────────────────────

export const fetchTrainingCatalogApi = async (): Promise<Catalog> => {
    const res = await api.get(`${BASE}/catalog`, AS_PERSON)
    return catalogSchema.parse(res.data.data)
}

export const fetchTrainingHomeApi = async (): Promise<TrainingHome> => {
    const res = await api.get(`${BASE}/home`, AS_PERSON)
    return homeSchema.parse(res.data.data)
}

export const fetchTrainingSettingsApi = async (): Promise<TrainingSettings> => {
    const res = await api.get(`${BASE}/settings`, AS_PERSON)
    return settingsSchema.parse(res.data.data)
}

export const updateTrainingSettingsApi = async (
    patch: TrainingSettingsPatch
): Promise<TrainingSettings> => {
    const res = await api.patch(`${BASE}/settings`, patch, WRITE)
    return settingsSchema.parse(res.data.data)
}

// ── Exercises ─────────────────────────────────────────────────

/** The query string the list takes. Empty values are left out. */
export const exerciseParams = (filters: ExerciseFilters, cursor?: string | null) => {
    const params: Record<string, string> = {}
    if (filters.sport_id) params.sport_id = filters.sport_id
    if (filters.category) params.category = filters.category
    if (filters.level) params.level = filters.level
    if (filters.space) params.space = filters.space
    if (filters.measure) params.measure = filters.measure
    if (filters.equipment && filters.equipment.length) params.equipment = filters.equipment.join(",")
    if (filters.q && filters.q.trim()) params.q = filters.q.trim()
    if (filters.mine) params.mine = "1"
    if (filters.fits) params.fits = "1"
    if (cursor) params.cursor = cursor
    return params
}

export const fetchExercisesApi = async (
    filters: ExerciseFilters,
    cursor?: string | null
): Promise<ExercisePage> => {
    const res = await api.get(`${BASE}/exercises`, {
        ...AS_PERSON,
        params: exerciseParams(filters, cursor),
    })
    return exercisePageSchema.parse(res.data.data)
}

export const fetchExerciseApi = async (id: string): Promise<ExerciseDetail> => {
    const res = await api.get(`${BASE}/exercises/${id}`, AS_PERSON)
    return exerciseDetailSchema.parse(res.data.data)
}

export const fetchExerciseHistoryApi = async (
    id: string,
    cursor?: string | null
): Promise<ExerciseHistory> => {
    const res = await api.get(`${BASE}/exercises/${id}/history`, {
        ...AS_PERSON,
        params: cursor ? { cursor } : {},
    })
    return exerciseHistorySchema.parse(res.data.data)
}

export const createExerciseApi = async (body: CustomExercisePayload): Promise<ExerciseDetail> => {
    const res = await api.post(`${BASE}/exercises`, body, WRITE)
    return exerciseDetailSchema.parse(res.data.data)
}

export const updateExerciseApi = async (
    id: string,
    body: Partial<CustomExercisePayload>
): Promise<ExerciseDetail> => {
    const res = await api.patch(`${BASE}/exercises/${id}`, body, WRITE)
    return exerciseDetailSchema.parse(res.data.data)
}

export const deleteExerciseApi = async (id: string): Promise<void> => {
    await api.post(`${BASE}/exercises/${id}/delete`, {}, WRITE)
}

export const fetchPrefillApi = async (exerciseIds: string[]): Promise<Prefill> => {
    const res = await api.get(`${BASE}/prefill`, {
        ...AS_PERSON,
        params: { exercise_ids: exerciseIds.join(",") },
    })
    return prefillSchema.parse(res.data.data)
}

// ── Routines ──────────────────────────────────────────────────

export type RoutineScope = "mine" | "official"

export const fetchRoutinesApi = async (
    scope: RoutineScope,
    sportId?: string | null
): Promise<RoutineItem[]> => {
    const params: Record<string, string> = { scope }
    if (sportId) params.sport_id = sportId
    const res = await api.get(`${BASE}/routines`, { ...AS_PERSON, params })
    return routineListSchema.parse(res.data.data).results
}

export const fetchRoutineApi = async (id: string): Promise<RoutineDetail> => {
    const res = await api.get(`${BASE}/routines/${id}`, AS_PERSON)
    return routineDetailSchema.parse(res.data.data)
}

export const createRoutineApi = async (body: RoutinePayload): Promise<RoutineDetail> => {
    const res = await api.post(`${BASE}/routines`, body, WRITE)
    return routineDetailSchema.parse(res.data.data)
}

export const updateRoutineApi = async (
    id: string,
    body: Partial<RoutinePayload>
): Promise<RoutineDetail> => {
    const res = await api.patch(`${BASE}/routines/${id}`, body, WRITE)
    return routineDetailSchema.parse(res.data.data)
}

export const deleteRoutineApi = async (id: string): Promise<void> => {
    await api.post(`${BASE}/routines/${id}/delete`, {}, WRITE)
}

/** Duplicate one of mine, or save a Goatza routine to my routines. */
export const copyRoutineApi = async (id: string): Promise<RoutineDetail> => {
    const res = await api.post(`${BASE}/routines/${id}/copy`, {}, WRITE)
    return routineDetailSchema.parse(res.data.data)
}

// ── Programs ──────────────────────────────────────────────────

/** Published programs for a sport (none: the player's primary sport), in order. */
export const listProgramsApi = async (sportId?: string | null): Promise<ProgramItem[]> => {
    const res = await api.get(`${BASE}/programs`, {
        ...AS_PERSON,
        params: sportId ? { sport_id: sportId } : {},
    })
    return programListSchema.parse(res.data.data).results
}

export const getProgramApi = async (id: string): Promise<ProgramDetail> => {
    const res = await api.get(`${BASE}/programs/${id}`, AS_PERSON)
    return programDetailSchema.parse(res.data.data)
}

/**
 * Start (or, with `switch`, switch to) a program: 201 new, 200 when it was
 * already the active one; both carry the detail. Refusals: plan_required (the
 * upgrade sheet opens on its own) and 409 program_active with
 * `data.active_program` (see `programActiveOf`).
 */
export const startProgramApi = async (
    id: string,
    options: { switch?: boolean } = {}
): Promise<ProgramDetail> => {
    const body = options.switch ? { switch: true } : {}
    const res = await api.post(`${BASE}/programs/${id}/start`, body, WRITE)
    return programAnswerSchema.parse(res.data.data).program
}

export const skipProgramDayApi = async (id: string): Promise<ProgramSkipped> => {
    const res = await api.post(`${BASE}/programs/${id}/skip-day`, {}, WRITE)
    return programSkippedSchema.parse(res.data.data)
}

export const leaveProgramApi = async (id: string): Promise<ProgramDetail> => {
    const res = await api.post(`${BASE}/programs/${id}/leave`, {}, WRITE)
    return programAnswerSchema.parse(res.data.data).program
}

// ── Sessions ──────────────────────────────────────────────────

/**
 * Save a session. 201 when new, 200 "Already saved" when this `client_id` was
 * saved before (a retry whose first answer was lost): both carry the session.
 * The outbox calls this; a screen never does directly.
 */
export const saveSessionApi = async (body: SessionPayload): Promise<SessionSaved> => {
    const res = await api.post(`${BASE}/sessions`, body, WRITE)
    return sessionSavedSchema.parse(res.data.data)
}

export const fetchSessionsApi = async (cursor?: string | null): Promise<SessionPage> => {
    const res = await api.get(`${BASE}/sessions`, {
        ...AS_PERSON,
        params: cursor ? { cursor } : {},
    })
    return sessionPageSchema.parse(res.data.data)
}

export const fetchSessionApi = async (id: string): Promise<SessionRead> => {
    const res = await api.get(`${BASE}/sessions/${id}`, AS_PERSON)
    return sessionReadSchema.parse(res.data.data)
}

export const updateSessionApi = async (
    id: string,
    body: SessionPatchPayload
): Promise<SessionPatched> => {
    const res = await api.patch(`${BASE}/sessions/${id}`, body, WRITE)
    return sessionPatchedSchema.parse(res.data.data)
}

export const deleteSessionApi = async (id: string): Promise<{ streak: Streak }> => {
    const res = await api.post(`${BASE}/sessions/${id}/delete`, {}, WRITE)
    return sessionDeletedSchema.parse(res.data.data)
}

/** `month` is "YYYY-MM". */
export const fetchTrainingCalendarApi = async (month: string): Promise<TrainingCalendar> => {
    const res = await api.get(`${BASE}/calendar`, { ...AS_PERSON, params: { month } })
    return calendarSchema.parse(res.data.data)
}

export const fetchTrainingBestsApi = async (): Promise<TrainingBests> => {
    const res = await api.get(`${BASE}/bests`, AS_PERSON)
    return bestsSchema.parse(res.data.data)
}

/**
 * One drill's progress. No metric / bucket = the server's default (the first
 * metric; the bucket of the latest set). A range past the free history comes
 * back clipped with `range.limited`, never refused.
 */
export const fetchExerciseProgressApi = async (
    exerciseId: string,
    options: { metric?: string | null; bucket?: number | null; days: ProgressDays }
): Promise<ExerciseProgress> => {
    const params: Record<string, string | number> = { days: options.days }
    if (options.metric) params.metric = options.metric
    if (options.bucket !== null && options.bucket !== undefined) params.bucket = options.bucket
    const res = await api.get(`${BASE}/exercises/${encodeURIComponent(exerciseId)}/progress`, {
        ...AS_PERSON,
        params,
    })
    return exerciseProgressSchema.parse(res.data.data)
}

/** Sessions, minutes, sets and matches per week, oldest first. */
export const fetchWeeklyProgressApi = async (weeks: ProgressWeeks): Promise<WeeklyProgress> => {
    const res = await api.get(`${BASE}/progress`, { ...AS_PERSON, params: { weeks } })
    return weeklyProgressSchema.parse(res.data.data)
}

/**
 * Somebody's training summary for their profile. The server answers ONE 404
 * for "hidden", "not a player", "no such user" and a block: that is null here.
 */
export const fetchTrainingSummaryApi = async (
    username: string
): Promise<TrainingSummary | null> => {
    try {
        const res = await api.get(`${BASE}/summary/${encodeURIComponent(username)}`, AS_PERSON)
        return summarySchema.parse(res.data.data)
    } catch (error) {
        const status = (error as { response?: { status?: number } })?.response?.status
        if (status === 404) return null
        throw error
    }
}
