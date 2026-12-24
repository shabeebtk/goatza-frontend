/**
 * Training: the contract with the backend (/training/, /streaks/me).
 *
 * Every payload is parsed here. Measure, category, level and space keys are
 * plain strings on purpose: the catalog is data on the server, and a key added
 * there must never break parsing here. Optional fields read safely: a missing
 * `pb` is null, a missing `shown` is true.
 *
 * Units: values are ALWAYS kg, metres and seconds, the way the server stores
 * them. units.ts converts at the input and at the display, nowhere else.
 */

import { z } from "zod"

import { challengeViewSchema, newBadgeSchema, sessionChallengeSchema } from "@/features/badges/types"

import { drillAnimationSchema } from "./drillAnimation"

const num = z.number()
const nullableNumber = z.number().nullable().catch(null)
const str = z.string()
const keyList = z.array(z.string()).catch([])

// ── Shared shapes ─────────────────────────────────────────────

export const SET_FIELDS = [
    "reps",
    "weight_kg",
    "seconds",
    "count",
    "distance_m",
    "made",
    "attempts",
    "rounds",
] as const
export type SetField = (typeof SET_FIELDS)[number]

export const TARGET_FIELDS = [
    "reps",
    "seconds",
    "count",
    "distance_m",
    "attempts",
    "weight_kg",
] as const
export type TargetField = (typeof TARGET_FIELDS)[number]

export const setValuesSchema = z.object({
    reps: nullableNumber.optional().transform((v) => v ?? null),
    weight_kg: nullableNumber.optional().transform((v) => v ?? null),
    seconds: nullableNumber.optional().transform((v) => v ?? null),
    count: nullableNumber.optional().transform((v) => v ?? null),
    distance_m: nullableNumber.optional().transform((v) => v ?? null),
    made: nullableNumber.optional().transform((v) => v ?? null),
    attempts: nullableNumber.optional().transform((v) => v ?? null),
    rounds: nullableNumber.optional().transform((v) => v ?? null),
})
export type SetValues = Record<SetField, number | null>

export const emptySetValues = (): SetValues => ({
    reps: null,
    weight_kg: null,
    seconds: null,
    count: null,
    distance_m: null,
    made: null,
    attempts: null,
    rounds: null,
})

export const pbSchema = z.object({
    metric: str,
    label: str,
    /** The set field the value is in, or "volume_kg". */
    field: str,
    value: num,
    bucket: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
    side: z.string().catch("").optional().transform((v) => v ?? ""),
    achieved_on: z.string().nullable().optional(),
    session_id: z.string().nullable().optional(),
})
export type PB = z.infer<typeof pbSchema>

export const newPbSchema = pbSchema.extend({
    exercise_id: z.string().optional(),
    exercise_name: z.string().catch(""),
    previous: z.number().nullable().catch(null).optional(),
})
export type NewPB = z.infer<typeof newPbSchema>

export const weekDaySchema = z.object({
    date: str,
    training: z.number().catch(0),
    matches: z.number().catch(0),
})
export type WeekDay = z.infer<typeof weekDaySchema>

export const streakSchema = z.object({
    current_weeks: z.number().catch(0),
    longest_weeks: z.number().catch(0),
    total_active_weeks: z.number().catch(0),
    last_active_week: z.string().nullable().catch(null),
    at_risk: z.boolean().catch(false),
    week: z.object({
        start: str,
        days: z.array(weekDaySchema),
        sessions: z.number().catch(0),
        matches: z.number().catch(0),
        goal: z.number().catch(3),
    }),
})
export type Streak = z.infer<typeof streakSchema>

export const HIGHLIGHT_KINDS = [
    "touches",
    "reps_touches",
    "on_target",
    "reps",
    "distance",
    "volume",
] as const

export const highlightSchema = z.object({
    kind: str,
    value: num,
    of: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
})
export type Highlight = z.infer<typeof highlightSchema>

export const statsSchema = z.object({
    exercises: z.number().catch(0),
    sets: z.number().catch(0),
    reps: z.number().catch(0),
    count: z.number().catch(0),
    made: z.number().catch(0),
    attempts: z.number().catch(0),
    distance_m: z.number().catch(0),
    volume_kg: z.number().catch(0),
    work_seconds: z.number().catch(0),
    highlight: highlightSchema.nullable().catch(null),
})
export type Stats = z.infer<typeof statsSchema>

const emptyStats = (): Stats => ({
    exercises: 0,
    sets: 0,
    reps: 0,
    count: 0,
    made: 0,
    attempts: 0,
    distance_m: 0,
    volume_kg: 0,
    work_seconds: 0,
    highlight: null,
})

const statsField = z
    .unknown()
    .transform((value) => {
        const parsed = statsSchema.safeParse(value ?? {})
        return parsed.success ? parsed.data : emptyStats()
    })

export const historyLimitSchema = z.object({
    days: z.number().nullable().catch(null),
    hidden_count: z.number().catch(0),
})
export type HistoryLimit = z.infer<typeof historyLimitSchema>

// ── Catalog ───────────────────────────────────────────────────

export const catalogRowSchema = z.object({
    key: str,
    name: str,
    icon: z.string().catch("").optional().transform((v) => v ?? ""),
    sport_ids: keyList,
    order: z.number().optional(),
})
export type CatalogRow = z.infer<typeof catalogRowSchema>

export const measureFieldSchema = z.object({
    key: str,
    label: str,
    unit: z.string().catch(""),
    decimals: z.number().catch(0),
    min: z.number().nullable().catch(null),
    max: z.number().nullable().catch(null),
})
export type MeasureField = z.infer<typeof measureFieldSchema>

export const measureSchema = z.object({
    key: str,
    label: str,
    fields: z.array(measureFieldSchema),
    optional_fields: z.array(measureFieldSchema).catch([]),
    targets: z.array(z.object({ key: str, required: z.boolean() })).catch([]),
    primary: z.string().catch(""),
    pb_metrics: z
        .array(
            z.object({
                key: str,
                label: str,
                field: str,
                best: z.string().catch("max"),
                bucket_field: z.string().nullable().catch(null),
            })
        )
        .catch([]),
})
export type Measure = z.infer<typeof measureSchema>

const labelled = z.array(z.object({ key: str, label: str })).catch([])

export const catalogSchema = z.object({
    sports: z
        .array(
            z.object({
                id: str,
                name: str,
                icon_name: z.string().catch(""),
                is_primary: z.boolean().catch(false),
            })
        )
        .catch([]),
    categories: z.array(catalogRowSchema).catch([]),
    equipment: z.array(catalogRowSchema).catch([]),
    goals: z.array(catalogRowSchema).catch([]),
    measures: z.array(measureSchema).catch([]),
    levels: labelled,
    spaces: labelled,
    season_phases: labelled,
    session_minutes: z.array(z.number()).catch([15, 30, 45, 60, 90]),
    card_designs: z
        .array(z.object({ key: str, label: str, pro: z.boolean().catch(false) }))
        .catch([]),
    limits: z.object({
        routines: z.object({
            limit: z.number().nullable().catch(null),
            used: z.number().catch(0),
            ceiling: z.number().catch(200),
        }),
        history_days: z.number().nullable().catch(null),
    }),
    pro: z.object({
        library: z.boolean().catch(true),
        card_designs: z.boolean().catch(true),
    }),
})
export type Catalog = z.infer<typeof catalogSchema>
export type CatalogSport = Catalog["sports"][number]

// ── Exercises ─────────────────────────────────────────────────

export const exerciseDefaultsSchema = z.object({
    sets: z.number().nullable().catch(null).optional().transform((v) => v ?? 3),
    reps: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
    seconds: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
    count: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
    distance_m: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
    attempts: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
    weight_kg: z.number().nullable().catch(null).optional().transform((v) => v ?? null),
    rest_seconds: z.number().nullable().catch(null).optional().transform((v) => v ?? 60),
})
export type ExerciseDefaults = z.infer<typeof exerciseDefaultsSchema>

export const exerciseItemSchema = z.object({
    id: str,
    slug: z.string().nullable().catch(null).optional().transform((v) => v ?? null),
    name: str,
    sport_ids: keyList,
    category: z.object({
        key: str,
        name: z.string().catch(""),
        icon: z.string().catch(""),
    }),
    level: z.string().catch(""),
    measure: str,
    per_side: z.boolean().catch(false),
    spaces: keyList,
    equipment: keyList,
    needs_partner: z.boolean().catch(false),
    access: z.string().catch("free"),
    locked: z.boolean().catch(false),
    is_custom: z.boolean().catch(false),
    thumb_url: z.string().nullable().catch(null).optional().transform((v) => v ?? null),
    media_kinds: keyList.optional().transform((v) => v ?? []),
    defaults: exerciseDefaultsSchema.catch({
        sets: 3,
        reps: null,
        seconds: null,
        count: null,
        distance_m: null,
        attempts: null,
        weight_kg: null,
        rest_seconds: 60,
    }),
    pb: pbSchema.nullable().catch(null).optional().transform((v) => v ?? null),
})
export type ExerciseItem = z.infer<typeof exerciseItemSchema>

export const exerciseMediaSchema = z.object({
    id: str,
    kind: str,
    label: z.string().catch(""),
    url: z.string().nullable().catch(null),
    poster_url: z.string().nullable().catch(null),
    youtube_id: z.string().nullable().catch(null),
    start_seconds: z.number().nullable().catch(null),
    end_seconds: z.number().nullable().catch(null),
    credit: z.string().catch(""),
    source_url: z.string().nullable().catch(null),
    duration_seconds: z.number().nullable().catch(null),
    width: z.number().nullable().catch(null),
    height: z.number().nullable().catch(null),
    // `kind: "animation"` only. One this version can't draw is null, and the player skips the row.
    animation: drillAnimationSchema.nullable().catch(null).optional().transform((v) => v ?? null),
    /** Switched off: only staff are sent one, to look at before players get it. */
    draft: z.boolean().catch(false).optional().transform((v) => v ?? false),
})
export type ExerciseMedia = z.infer<typeof exerciseMediaSchema>

export const loggedSetSchema = setValuesSchema.extend({
    order: z.number().catch(0),
    side: z.string().catch(""),
})
export type LoggedSet = SetValues & { order: number; side: string }

export const lastTimeSchema = z.object({
    session_id: str,
    local_date: str,
    sets: z.array(loggedSetSchema),
})
export type LastTime = z.infer<typeof lastTimeSchema>

const variantSchema = z.object({ id: str, name: str }).nullable().catch(null)

export const exerciseDetailSchema = exerciseItemSchema.extend({
    summary: z.string().catch(""),
    steps: keyList,
    cues: keyList,
    mistakes: keyList,
    focus: keyList,
    positions: keyList,
    easier: variantSchema.optional().transform((v) => v ?? null),
    harder: variantSchema.optional().transform((v) => v ?? null),
    media: z.array(exerciseMediaSchema).catch([]),
    pbs: z.array(pbSchema).catch([]),
    last: lastTimeSchema.nullable().catch(null).optional().transform((v) => v ?? null),
})
export type ExerciseDetail = z.infer<typeof exerciseDetailSchema>

export const exercisePageSchema = z.object({
    results: z.array(exerciseItemSchema),
    next_cursor: z.string().nullable().catch(null),
})
export type ExercisePage = z.infer<typeof exercisePageSchema>

export const exerciseHistorySchema = z.object({
    results: z.array(
        z.object({
            session_id: str,
            local_date: str,
            name: z.string().catch(""),
            sets: z.array(loggedSetSchema),
        })
    ),
    next_cursor: z.string().nullable().catch(null),
    history_limit: historyLimitSchema,
})
export type ExerciseHistory = z.infer<typeof exerciseHistorySchema>

export const prefillSchema = z.object({
    items: z.record(
        z.string(),
        z.object({
            last: lastTimeSchema.nullable().catch(null),
            pbs: z.array(pbSchema).catch([]),
        })
    ),
})
export type Prefill = z.infer<typeof prefillSchema>

// ── Routines ──────────────────────────────────────────────────

export const routineItemSchema = z.object({
    id: str,
    name: str,
    description: z.string().catch(""),
    sport_ids: keyList,
    focus: z.string().catch(""),
    level: z.string().catch(""),
    access: z.string().catch("free"),
    locked: z.boolean().catch(false),
    is_official: z.boolean().catch(false),
    folder: z.string().catch(""),
    exercises_count: z.number().catch(0),
    estimated_minutes: z.number().catch(0),
    equipment: keyList,
    spaces: keyList,
    last_used_at: z.string().nullable().catch(null),
    updated_at: z.string().nullable().catch(null),
    preview: keyList,
    thumb_url: z.string().nullable().catch(null).optional().transform((v) => v ?? null),
})
export type RoutineItem = z.infer<typeof routineItemSchema>

export const routineEntrySchema = z.object({
    id: str,
    exercise: z.object({
        id: str,
        name: str,
        measure: str,
        per_side: z.boolean().catch(false),
        category_key: z.string().catch(""),
        thumb_url: z.string().nullable().catch(null),
        locked: z.boolean().catch(false),
        available: z.boolean().catch(true),
    }),
    order: z.number().catch(0),
    group: z.number().nullable().catch(null),
    sets: z.number().catch(1),
    reps: z.number().nullable().catch(null),
    seconds: z.number().nullable().catch(null),
    count: z.number().nullable().catch(null),
    distance_m: z.number().nullable().catch(null),
    attempts: z.number().nullable().catch(null),
    weight_kg: z.number().nullable().catch(null),
    rest_seconds: z.number().catch(60),
    notes: z.string().catch(""),
})
export type RoutineEntry = z.infer<typeof routineEntrySchema>

export const routineDetailSchema = routineItemSchema.extend({
    items: z.array(routineEntrySchema),
})
export type RoutineDetail = z.infer<typeof routineDetailSchema>

export const routineListSchema = z.object({ results: z.array(routineItemSchema) })

// ── Programs ──────────────────────────────────────────────────

/** "Week 2 · Day 1": how a program day is named everywhere. */
export const programDayRefSchema = z.object({
    id: str,
    week: z.number().catch(1),
    order: z.number().catch(1),
    title: z.string().catch(""),
})
export type ProgramDayRef = z.infer<typeof programDayRefSchema>

/**
 * A program's summary for one player: a ProgramItem's `enrollment`, home's
 * `program`, a session save's `program`, a skip's `summary`. `status` and
 * `kind` are plain strings, like every key from the server.
 */
export const programSummarySchema = z.object({
    id: z.string().optional(),
    program_id: str,
    name: z.string().catch(""),
    status: z.string().catch("active"),
    done_days: z.number().catch(0),
    total_days: z.number().catch(0),
    progress: z.number().catch(0),
    current_day: programDayRefSchema.nullable().catch(null),
    day_done: z
        .object({
            week: z.number().catch(1),
            order: z.number().catch(1),
            title: z.string().catch(""),
            kind: z.string().catch("done"),
        })
        .nullable()
        .catch(null),
    completed: z.boolean().catch(false),
    started_at: z.string().nullable().optional(),
    completed_at: z.string().nullable().optional(),
})
export type ProgramSummary = z.infer<typeof programSummarySchema>

export const programItemSchema = z.object({
    id: str,
    slug: z.string().catch(""),
    name: str,
    summary: z.string().catch(""),
    level: z.string().catch(""),
    access: z.string().catch("free"),
    locked: z.boolean().catch(false),
    sport_ids: keyList,
    goals: keyList,
    weeks_count: z.number().catch(0),
    days_count: z.number().catch(0),
    days_per_week: z.number().catch(3),
    estimated_minutes: z.number().nullable().catch(null),
    equipment: keyList,
    spaces: keyList,
    thumb_url: z.string().nullable().catch(null).optional().transform((v) => v ?? null),
    enrollment: programSummarySchema.nullable().catch(null),
})
export type ProgramItem = z.infer<typeof programItemSchema>

export const PROGRAM_DAY_STATES = ["done", "skipped", "current", "upcoming"] as const

export const programDaySchema = z.object({
    id: str,
    order: z.number().catch(1),
    title: z.string().catch(""),
    notes: z.string().catch(""),
    routine: z.object({
        id: str,
        name: z.string().catch(""),
        estimated_minutes: z.number().catch(0),
        exercises_count: z.number().catch(0),
        locked: z.boolean().catch(false),
        available: z.boolean().catch(true),
        preview: keyList,
    }),
    state: z.string().catch("upcoming"),
    completed_at: z.string().nullable().catch(null),
    session_id: z.string().nullable().catch(null),
})
export type ProgramDay = z.infer<typeof programDaySchema>

export const programWeekSchema = z.object({
    number: z.number().catch(1),
    title: z.string().catch(""),
    notes: z.string().catch(""),
    days: z.array(programDaySchema).catch([]),
})
export type ProgramWeek = z.infer<typeof programWeekSchema>

export const programDetailSchema = programItemSchema.extend({
    description: z.string().catch(""),
    weeks: z.array(programWeekSchema).catch([]),
})
export type ProgramDetail = z.infer<typeof programDetailSchema>

export const programListSchema = z.object({ results: z.array(programItemSchema) })

/** POST …/start and …/leave. */
export const programAnswerSchema = z.object({ program: programDetailSchema })

/** POST …/skip-day. */
export const programSkippedSchema = z.object({
    program: programDetailSchema,
    summary: programSummarySchema,
    new_badges: z.array(newBadgeSchema).catch([]),
})
export type ProgramSkipped = z.infer<typeof programSkippedSchema>

/** Home's `program`: the summary plus the current day's routine. */
export const homeProgramSchema = programSummarySchema.extend({
    routine: z
        .object({
            id: str,
            name: z.string().catch(""),
            estimated_minutes: z.number().catch(0),
            exercises_count: z.number().catch(0),
        })
        .nullable()
        .catch(null),
})
export type HomeProgram = z.infer<typeof homeProgramSchema>

/** 409 program_active's `active_program`. */
export type ActiveProgram = { id: string; name: string }

// ── Sessions ──────────────────────────────────────────────────

export const sessionItemSchema = z.object({
    id: str,
    name: str,
    local_date: str,
    started_at: str,
    duration_seconds: z.number().catch(0),
    stats: statsField,
    pb_count: z.number().catch(0),
    exercises_count: z.number().catch(0),
    preview: keyList,
    sport_id: z.string().nullable().catch(null),
    source: z.string().catch("live"),
    feel: z.number().nullable().catch(null),
})
export type SessionItem = z.infer<typeof sessionItemSchema>

export const sessionSetSchema = setValuesSchema.extend({
    id: str,
    order: z.number().catch(0),
    side: z.string().catch(""),
    target: z.record(z.string(), z.number().nullable()).nullable().catch(null),
    pb_metrics: keyList,
})
export type SessionSet = z.infer<typeof sessionSetSchema>

export const sessionExerciseSchema = z.object({
    id: str,
    exercise: z.object({
        id: str,
        name: str,
        measure: str,
        per_side: z.boolean().catch(false),
        category_key: z.string().catch(""),
        thumb_url: z.string().nullable().catch(null),
        is_custom: z.boolean().catch(false),
        available: z.boolean().catch(true),
    }),
    name: str,
    measure: str,
    per_side: z.boolean().catch(false),
    order: z.number().catch(0),
    group: z.number().nullable().catch(null),
    notes: z.string().catch(""),
    sets: z.array(sessionSetSchema),
})
export type SessionExercise = z.infer<typeof sessionExerciseSchema>

export const sessionDetailSchema = sessionItemSchema.extend({
    ended_at: str,
    timezone: z.string().catch("Asia/Kolkata"),
    notes: z.string().catch(""),
    routine_id: z.string().nullable().catch(null),
    exercises: z.array(sessionExerciseSchema),
})
export type SessionDetail = z.infer<typeof sessionDetailSchema>

export const lockedSessionSchema = z.object({
    locked: z.literal(true),
    id: str,
    name: str,
    local_date: str,
})
export type LockedSession = z.infer<typeof lockedSessionSchema>

export const sessionReadSchema = z.union([lockedSessionSchema, sessionDetailSchema])
export type SessionRead = LockedSession | SessionDetail
export const isLockedSession = (value: SessionRead): value is LockedSession =>
    "locked" in value && value.locked === true

export const sessionPageSchema = z.object({
    results: z.array(sessionItemSchema),
    next_cursor: z.string().nullable().catch(null),
    history_limit: historyLimitSchema,
})
export type SessionPage = z.infer<typeof sessionPageSchema>

export const sessionSavedSchema = z.object({
    session: sessionDetailSchema,
    new_pbs: z.array(newPbSchema).catch([]),
    streak: streakSchema,
    // Badges this save earned (the highest tier reached). An older server, or
    // one whose evaluation failed, sends none: never a reason to fail the save.
    new_badges: z.array(newBadgeSchema).catch([]),
    // The program day this session finished (only the player's current day
    // counts), else null; null on a 200 re-send too. An older server sends none.
    program: programSummarySchema.nullable().catch(null),
    // The joined, running challenges and where this save left each one
    // (`completed_now` when it reached the target). None on a re-send.
    challenges: z.array(sessionChallengeSchema).catch([]),
})
export type SessionSaved = z.infer<typeof sessionSavedSchema>

export const sessionPatchedSchema = z.object({
    session: sessionDetailSchema,
    streak: streakSchema,
    // An edit can earn a badge too (more sets, a longer session).
    new_badges: z.array(newBadgeSchema).catch([]),
    // …and complete a challenge.
    challenges: z.array(sessionChallengeSchema).catch([]),
})
export type SessionPatched = z.infer<typeof sessionPatchedSchema>

export const sessionDeletedSchema = z.object({
    deleted: z.literal(true),
    streak: streakSchema,
})

export const calendarSchema = z.object({
    month: str,
    days: z.array(weekDaySchema),
})
export type TrainingCalendar = z.infer<typeof calendarSchema>

export const bestsSchema = z.object({
    exercises: z.array(
        z.object({
            exercise: z.object({
                id: str,
                name: str,
                measure: str,
                category_key: z.string().catch(""),
                thumb_url: z.string().nullable().catch(null),
            }),
            pbs: z.array(pbSchema),
        })
    ),
})
export type TrainingBests = z.infer<typeof bestsSchema>

export const summarySchema = z.object({
    username: str,
    is_owner: z.boolean().catch(false),
    shown: z.boolean().catch(true).optional().transform((v) => v ?? true),
    per_week: z.number().catch(0),
    sessions_4w: z.number().catch(0),
    total_sessions: z.number().catch(0),
    current_streak_weeks: z.number().catch(0),
    longest_streak_weeks: z.number().catch(0),
    since: z.string().nullable().catch(null),
})
export type TrainingSummary = z.infer<typeof summarySchema>

export const cardSchema = z.object({
    id: str,
    name: str,
    local_date: str,
    duration_seconds: z.number().catch(0),
    stats: statsField,
    exercises_count: z.number().catch(0),
    sets: z.number().catch(0),
    new_pbs: z
        .array(
            z.object({
                exercise_name: str,
                metric: str,
                label: str,
                field: str,
                value: num,
            })
        )
        .catch([]),
    streak_weeks: z.number().catch(0),
    week: z.object({ sessions: z.number().catch(0), goal: z.number().catch(3) }),
    user: z.object({
        name: z.string().catch(""),
        username: z.string().catch(""),
        photo_url: z.string().nullable().catch(null),
    }),
    units: z.object({
        weight: z.string().catch("kg"),
        distance: z.string().catch("metric"),
    }),
    designs: z.object({ allowed: keyList, all: keyList }),
})
export type SessionCardData = z.infer<typeof cardSchema>

// ── Progress ──────────────────────────────────────────────────

/** The ranges the drill chart offers, in days; 0 is everything. */
export const PROGRESS_DAYS = [30, 90, 180, 365, 0] as const
export type ProgressDays = (typeof PROGRESS_DAYS)[number]
/** The weekly overview's ranges, in weeks. */
export const PROGRESS_WEEKS = [4, 12, 26, 52] as const
export type ProgressWeeks = (typeof PROGRESS_WEEKS)[number]

export const progressMetricSchema = z.object({
    key: str,
    label: str,
    /** The set field the values are in, or "volume_kg". */
    field: str,
    /** "max" (more is better) or "min" (a time: less is better). */
    best: z.enum(["max", "min"]).catch("max"),
})
export type ProgressMetric = z.infer<typeof progressMetricSchema>

export const progressPointSchema = z.object({
    date: str,
    value: num,
    session_id: str,
})
export type ProgressPoint = z.infer<typeof progressPointSchema>

export const progressSeriesSchema = z.object({
    /** "" for a two-sided drill's one line; "left" / "right" per side. */
    side: z.enum(["", "left", "right"]).catch(""),
    points: z.array(progressPointSchema).catch([]),
})
export type ProgressSeries = z.infer<typeof progressSeriesSchema>

export const exerciseProgressSchema = z.object({
    metric: progressMetricSchema,
    metrics: z.array(progressMetricSchema).catch([]),
    /** A bucketed metric's buckets ("30 s", "20 m"), most-logged first; [] otherwise. */
    buckets: z
        .array(z.object({ bucket: num, label: z.string().catch(""), sessions: z.number().catch(0) }))
        .catch([]),
    /** The bucket shown: 0 when the metric has none, null when nothing is logged yet. */
    bucket: z.number().nullable().catch(null),
    per_side: z.boolean().catch(false),
    series: z.array(progressSeriesSchema).catch([]),
    /** All-time, never clipped to the range. */
    pb: z
        .object({
            value: num,
            achieved_on: z.string().catch(""),
            side: z.string().catch(""),
        })
        .nullable()
        .catch(null),
    range: z.object({
        days_requested: z.number().catch(90),
        /** 0 = everything. */
        days_shown: z.number().catch(90),
        limited: z.boolean().catch(false),
    }),
})
export type ExerciseProgress = z.infer<typeof exerciseProgressSchema>

export const progressWeekSchema = z.object({
    /** The Monday, "YYYY-MM-DD". */
    start: str,
    sessions: z.number().catch(0),
    minutes: z.number().catch(0),
    sets: z.number().catch(0),
    matches: z.number().catch(0),
})
export type ProgressWeek = z.infer<typeof progressWeekSchema>

export const weeklyProgressSchema = z.object({
    /** Oldest first; the last is the current, unfinished week. */
    weeks: z.array(progressWeekSchema).catch([]),
    totals: z.object({
        sessions: z.number().catch(0),
        minutes: z.number().catch(0),
        active_weeks: z.number().catch(0),
    }),
    range: z.object({
        weeks_requested: z.number().catch(12),
        weeks_shown: z.number().catch(12),
        limited: z.boolean().catch(false),
    }),
})
export type WeeklyProgress = z.infer<typeof weeklyProgressSchema>

// ── Home and settings ─────────────────────────────────────────

export const homeSchema = z.object({
    onboarded: z.boolean().catch(false),
    streak: streakSchema,
    recent: z.array(sessionItemSchema).catch([]),
    mine: z.array(routineItemSchema).catch([]),
    suggested: z.array(routineItemSchema).catch([]),
    /** The active program, or null. */
    program: homeProgramSchema.nullable().catch(null),
    /** Programs to start: only sent while there is no active program. */
    programs_suggested: z.array(programItemSchema).catch([]),
    /**
     * The home's Challenge card: a joined running one, else one completed,
     * else one to join; null for none (and when the server's read failed).
     */
    challenge: challengeViewSchema.nullable().catch(null),
})
export type TrainingHome = z.infer<typeof homeSchema>

export const settingsSchema = z.object({
    goals: keyList,
    spaces: keyList,
    equipment: keyList,
    weekly_goal: z.number().catch(3),
    session_minutes: z.number().catch(30),
    season_phase: z.string().catch(""),
    units_weight: z.enum(["kg", "lb"]).catch("kg"),
    units_distance: z.enum(["metric", "imperial"]).catch("metric"),
    rest_default_seconds: z.number().catch(60),
    sound: z.boolean().catch(true),
    vibration: z.boolean().catch(true),
    voice_countdown: z.boolean().catch(false),
    reminders_enabled: z.boolean().catch(false),
    reminder_days: z.array(z.number()).catch([0, 2, 4]),
    reminder_time: z.string().catch("18:00"),
    timezone: z.string().catch("Asia/Kolkata"),
    streak_nudge: z.boolean().catch(true),
    show_on_profile: z.boolean().catch(false),
    onboarded: z.boolean().catch(false),
    next_reminder_at: z.string().nullable().catch(null),
})
export type TrainingSettings = z.infer<typeof settingsSchema>
export type TrainingSettingsPatch = Partial<Omit<TrainingSettings, "next_reminder_at">>

export type Units = Pick<TrainingSettings, "units_weight" | "units_distance">
export const DEFAULT_UNITS: Units = { units_weight: "kg", units_distance: "metric" }

// ── Write bodies ──────────────────────────────────────────────

export type CustomExercisePayload = {
    name: string
    category: string
    measure: string
    per_side: boolean
    sport_ids?: string[]
    summary?: string
    steps?: string[]
    spaces?: string[]
    equipment?: string[]
    defaults?: Partial<Record<TargetField | "sets" | "rest_seconds", number>>
    youtube_url?: string
}

export type RoutineItemPayload = {
    exercise_id: string
    group?: number | null
    sets: number
    reps?: number | null
    seconds?: number | null
    count?: number | null
    distance_m?: number | null
    attempts?: number | null
    weight_kg?: number | null
    rest_seconds?: number
    notes?: string
}

export type RoutinePayload = {
    name: string
    description?: string
    folder?: string
    sport_ids?: string[]
    items: RoutineItemPayload[]
}

export type SessionSetPayload = Partial<Record<SetField, number>> & {
    order: number
    side?: "left" | "right"
    target?: Partial<Record<TargetField, number>>
}

export type SessionExercisePayload = {
    exercise_id: string
    order: number
    group?: number | null
    notes?: string
    sets: SessionSetPayload[]
}

export type SessionPayload = {
    client_id: string
    routine_id?: string | null
    name: string
    sport_id?: string | null
    source: "live" | "logged"
    started_at: string
    ended_at: string
    duration_seconds: number
    local_date: string
    timezone: string
    feel?: number | null
    notes?: string
    exercises: SessionExercisePayload[]
    /** The program day this session trains. Only the player's current day counts; anything else is ignored. */
    program_day_id?: string | null
}

/** started_at: sent only when the date or time was changed; the server then sets ended_at = start + duration. */
export type SessionPatchPayload = Partial<
    Pick<SessionPayload, "name" | "notes" | "feel" | "local_date" | "started_at" | "duration_seconds" | "exercises">
>

export type ExerciseFilters = {
    sport_id?: string
    category?: string
    level?: string
    space?: string
    equipment?: string[]
    measure?: string
    q?: string
    mine?: boolean
    fits?: boolean
}
