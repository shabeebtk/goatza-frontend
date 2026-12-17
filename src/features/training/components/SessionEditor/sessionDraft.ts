/**
 * The session editor's draft, pure. Shared by "edit a session"
 * (/training/history/[id]/edit, a PATCH) and "log a past session"
 * (/training/log, through the outbox with source "logged").
 *
 * Values are kept as the text in their boxes, in the player's units, and
 * converted only when saving (the builder's rule). Every row present is saved:
 * there is no tick. Error keys are the server's own paths
 * ("exercises[2].sets[0].count"), so a refusal maps straight onto its row.
 *
 * The server's rules, mirrored so most mistakes never leave the phone:
 * - the date is within the last 365 days and not after today (training zone);
 * - a start is not in the future (logged, or moved on an edit), nor is its end
 *   (start + duration); the duration
 *   is 1 min – 12 h. An edit may lengthen a session or move its start: the
 *   server then sets ended_at = started_at + duration (corrections after the
 *   fact), so there is no "longer than it ran" rule;
 * - 1–30 exercises, 1–30 sets each, 300 in all; values in the catalog's ranges;
 * - an exercise that was deleted can't be saved again, so changing the
 *   exercises means removing it first. An edit that leaves the exercises alone
 *   doesn't send them at all.
 */

import { newSessionToken } from "@/shared/services/places.service"

import { LIVE_LIMITS } from "../../store/liveSessionLogic"
import type {
    Catalog,
    ExerciseItem,
    RoutineDetail,
    SessionDetail,
    SessionExercisePayload,
    SessionPatchPayload,
    SessionPayload,
    SessionSetPayload,
    SetField,
    TargetField,
    Units,
} from "../../types"
import { SET_FIELDS, TARGET_FIELDS } from "../../types"
import { fieldError, fromInputText, measureFields, toInputText } from "../../utils/fieldInput"
import { addDays, daysBetween, instantFromLocal } from "../../utils/localDate"
import { measureSpec } from "../../utils/measures"

export const EDITOR_LIMITS = {
    nameMax: 80,
    notesMax: 1000,
    exerciseNotesMax: 200,
    durationMaxSeconds: 43_200,
    historyDays: 365,
    ...LIVE_LIMITS,
} as const

/** The server's grace for a start "in the future" (clock drift). */
const FUTURE_GRACE_MS = 5 * 60_000

export type EditorSide = "" | "left" | "right"

export type EditorSet = {
    key: string
    side: EditorSide
    values: Partial<Record<SetField, string>>
    /** Carried through untouched; also the placeholder in its boxes. */
    target: Partial<Record<TargetField, number>> | null
}

export type EditorExercise = {
    key: string
    exerciseId: string
    name: string
    measure: string
    perSide: boolean
    categoryKey: string
    /** False once the exercise was deleted: it can't be saved again. */
    available: boolean
    group: number | null
    notes: string
    sets: EditorSet[]
}

export type SessionDraft = {
    date: string
    /** "HH:MM", a 15-minute slot. Sent when logging, and on an edit only when it (or the date) changed. */
    time: string
    hours: string
    minutes: string
    name: string
    feel: number | null
    notes: string
    routineId: string | null
    sportId: string | null
    exercises: EditorExercise[]
}

export type DraftErrors = Record<string, string>

const key = () => newSessionToken()

const pad2 = (n: number) => String(n).padStart(2, "0")

// ── Time ──────────────────────────────────────────────────────

/** Every 15 minutes of the day: "00:00" … "23:45". */
export const TIME_SLOTS: string[] = Array.from({ length: 96 }, (_, i) => `${pad2(Math.floor(i / 4))}:${pad2((i % 4) * 15)}`)

/** "6:30 pm" for "18:30". */
export const slotLabel = (slot: string): string => {
    const [h, m] = slot.split(":").map(Number)
    const half = h < 12 ? "am" : "pm"
    const hour = h % 12 === 0 ? 12 : h % 12
    return `${hour}:${pad2(m)} ${half}`
}

/** The wall clock "HH:MM" of `instant` in `tz`. */
export const clockIn = (tz: string, instant: Date | number): string => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        hour: "2-digit",
        minute: "2-digit",
    }).formatToParts(instant)
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0) % (type === "hour" ? 24 : 60)
    return `${pad2(get("hour"))}:${pad2(get("minute"))}`
}

/** Down to the 15-minute slot it falls in. */
export const toSlot = (clock: string): string => {
    const [h, m] = clock.split(":").map(Number)
    return `${pad2(h || 0)}:${pad2(Math.floor((m || 0) / 15) * 15)}`
}

export const durationOf = (draft: Pick<SessionDraft, "hours" | "minutes">): number =>
    (Number(draft.hours) || 0) * 3600 + (Number(draft.minutes) || 0) * 60

const splitDuration = (seconds: number) => ({
    hours: String(Math.floor(seconds / 3600)),
    minutes: String(Math.floor((seconds % 3600) / 60)),
})

// ── Building ──────────────────────────────────────────────────

const targetOf = (source: Partial<Record<TargetField, number | null>>): Partial<Record<TargetField, number>> | null => {
    const target: Partial<Record<TargetField, number>> = {}
    for (const field of TARGET_FIELDS) {
        const value = source[field]
        if (typeof value === "number") target[field] = value
    }
    return Object.keys(target).length ? target : null
}

const emptyRows = (count: number, perSide: boolean, target: EditorSet["target"]): EditorSet[] => {
    const rows: EditorSet[] = []
    for (let i = 0; i < count; i += 1) {
        for (const side of perSide ? (["left", "right"] as const) : ([""] as const)) {
            rows.push({ key: key(), side, values: {}, target: target ? { ...target } : null })
        }
    }
    return rows
}

export const emptyDraft = ({
    today,
    timeZone,
    now = Date.now(),
    durationSeconds = 3600,
}: {
    today: string
    timeZone: string
    now?: number
    durationSeconds?: number
}): SessionDraft => {
    // Started an hour ago (or at midnight): a session that ended about now.
    const started = clockIn(timeZone, now - durationSeconds * 1000)
    const nowClock = clockIn(timeZone, now)
    const time = started > nowClock ? "00:00" : toSlot(started)
    return {
        date: today,
        time,
        ...splitDuration(durationSeconds),
        name: "Training",
        feel: null,
        notes: "",
        routineId: null,
        sportId: null,
        exercises: [],
    }
}

export const draftFromSession = (session: SessionDetail, units: Units): SessionDraft => ({
    date: session.local_date,
    time: toSlot(clockIn(session.timezone, new Date(session.started_at))),
    ...splitDuration(session.duration_seconds),
    name: session.name,
    feel: session.feel,
    notes: session.notes,
    routineId: session.routine_id,
    sportId: session.sport_id,
    exercises: session.exercises.map((exercise) => ({
        key: key(),
        exerciseId: exercise.exercise.id,
        name: exercise.name || exercise.exercise.name,
        measure: exercise.measure || exercise.exercise.measure,
        perSide: exercise.per_side,
        categoryKey: exercise.exercise.category_key,
        available: exercise.exercise.available,
        group: exercise.group,
        notes: exercise.notes,
        sets: exercise.sets.map((set) => {
            const values: EditorSet["values"] = {}
            for (const field of SET_FIELDS) {
                const value = set[field]
                if (value != null) values[field] = toInputText(field, value, units)
            }
            return {
                key: key(),
                side: set.side === "left" || set.side === "right" ? set.side : "",
                values,
                target: set.target ? targetOf(set.target as Partial<Record<TargetField, number | null>>) : null,
            }
        }),
    })),
})

export const exerciseFromPick = (item: ExerciseItem): EditorExercise => ({
    key: key(),
    exerciseId: item.id,
    name: item.name,
    measure: item.measure,
    perSide: item.per_side,
    categoryKey: item.category.key,
    available: true,
    group: null,
    notes: "",
    sets: emptyRows(Math.max(1, Math.min(item.defaults.sets ?? 3, EDITOR_LIMITS.setsPerExercise)), item.per_side, targetOf(item.defaults)),
})

/** A routine as a starting point: its available items, its name, its sport. */
export const draftFromRoutine = (draft: SessionDraft, routine: RoutineDetail): SessionDraft => ({
    ...draft,
    name: routine.name,
    routineId: routine.id,
    sportId: routine.sport_ids[0] ?? null,
    exercises: routine.items
        .filter((item) => item.exercise.available)
        .slice(0, EDITOR_LIMITS.exercises)
        .map((item) => ({
            key: key(),
            exerciseId: item.exercise.id,
            name: item.exercise.name,
            measure: item.exercise.measure,
            perSide: item.exercise.per_side,
            categoryKey: item.exercise.category_key,
            available: true,
            group: item.group,
            notes: "",
            sets: emptyRows(Math.max(1, Math.min(item.sets, EDITOR_LIMITS.setsPerExercise)), item.exercise.per_side, targetOf(item)),
        })),
})

/** One more set (a left + right pair for a per-side drill), the last one's target carried. */
export const addSetTo = (exercise: EditorExercise): EditorExercise => {
    const last = exercise.sets[exercise.sets.length - 1]
    return { ...exercise, sets: [...exercise.sets, ...emptyRows(1, exercise.perSide, last?.target ?? null)] }
}

/**
 * Each row's number and name, worked out before rendering: "1" / "Set 1", or
 * for a per-side drill "1L" / "Set 1, left" and "1R" / "Set 1, right". The
 * live screen's rule (roundOf in liveSessionLogic): left and right share one
 * number, a pair per round.
 */
export const setLabels = (sets: Pick<EditorSet, "side">[], perSide: boolean): { label: string; name: string }[] =>
    sets.map((set, index) => {
        const round = (perSide ? Math.floor(index / 2) : index) + 1
        const side = set.side === "left" || set.side === "right" ? set.side : ""
        return {
            label: `${round}${side ? (side === "left" ? "L" : "R") : ""}`,
            name: `Set ${round}${side ? `, ${side}` : ""}`,
        }
    })

export const totalSets = (exercises: EditorExercise[]): number =>
    exercises.reduce((total, exercise) => total + exercise.sets.length, 0)

/** Why another set can't be added, or null. */
export const setRoomError = (exercises: EditorExercise[], exercise: EditorExercise): string | null => {
    const adding = exercise.perSide ? 2 : 1
    if (exercise.sets.length + adding > EDITOR_LIMITS.setsPerExercise) return `Up to ${EDITOR_LIMITS.setsPerExercise} sets per exercise.`
    if (totalSets(exercises) + adding > EDITOR_LIMITS.sets) return `A session can have up to ${EDITOR_LIMITS.sets} sets.`
    return null
}

// ── Checking ──────────────────────────────────────────────────

/** The columns a set of this measure shows. */
export const columnsFor = (catalog: Catalog | undefined, measure: string): SetField[] => {
    const spec = measureSpec(measure, catalog?.measures.find((row) => row.key === measure))
    return spec.columns
}

export type ValidateContext = {
    mode: "edit" | "log"
    catalog: Catalog | undefined
    units: Units
    today: string
    /** Where the start is read: the training zone when logging, the session's own zone on an edit. */
    timeZone: string
    now?: number
    /** Edit only: whether the exercises changed (they are sent only then). */
    exercisesChanged?: boolean
}

export const validateSessionDraft = (draft: SessionDraft, context: ValidateContext): DraftErrors => {
    const errors: DraftErrors = {}
    const { catalog, units, today } = context

    // The date: the last 365 days, never after today.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) errors.local_date = "Choose a date."
    else if (daysBetween(draft.date, today) < 0) errors.local_date = "That's after today."
    else if (daysBetween(draft.date, today) > EDITOR_LIMITS.historyDays) errors.local_date = "Choose a date within the last year."

    if (!errors.local_date) {
        const start = instantFromLocal(draft.date, draft.time, context.timeZone).getTime()
        if (start > (context.now ?? Date.now()) + FUTURE_GRACE_MS) errors.started_at = "That's later than now."
    }

    const duration = durationOf(draft)
    if (duration <= 0) errors.duration_seconds = "Enter how long you trained."
    else if (duration > EDITOR_LIMITS.durationMaxSeconds) errors.duration_seconds = "At most 12 hours."
    else if (!errors.local_date && !errors.started_at) {
        // The server refuses an end (start + duration) in the future too, with
        // the same grace. The slot is the start rounded DOWN, so an untouched
        // session never trips this.
        const end = instantFromLocal(draft.date, draft.time, context.timeZone).getTime() + duration * 1000
        if (end > (context.now ?? Date.now()) + FUTURE_GRACE_MS) errors.duration_seconds = "That ends later than now."
    }

    if (draft.name.trim().length > EDITOR_LIMITS.nameMax) errors.name = `At most ${EDITOR_LIMITS.nameMax} characters.`
    if (draft.notes.length > EDITOR_LIMITS.notesMax) errors.notes = `At most ${EDITOR_LIMITS.notesMax} characters.`

    const checkExercises = context.mode === "log" || context.exercisesChanged !== false
    if (!checkExercises) return errors

    if (draft.exercises.length === 0) errors.exercises = "Add at least one exercise."
    else if (draft.exercises.length > EDITOR_LIMITS.exercises) errors.exercises = `A session can have up to ${EDITOR_LIMITS.exercises} exercises.`
    else if (totalSets(draft.exercises) > EDITOR_LIMITS.sets) errors.exercises = `A session can have up to ${EDITOR_LIMITS.sets} sets.`

    draft.exercises.forEach((exercise, index) => {
        const prefix = `exercises[${index}]`
        if (!exercise.available) {
            errors[`${prefix}.exercise_id`] = "This exercise was deleted. Remove it to save changes to the exercises."
            return
        }
        if (exercise.notes.length > EDITOR_LIMITS.exerciseNotesMax) {
            errors[`${prefix}.notes`] = `At most ${EDITOR_LIMITS.exerciseNotesMax} characters.`
        }
        if (exercise.sets.length === 0) {
            errors[`${prefix}.sets`] = "Add at least one set."
            return
        }
        const rules = measureFields(catalog, exercise.measure)
        const spec = measureSpec(exercise.measure, catalog?.measures.find((row) => row.key === exercise.measure))
        exercise.sets.forEach((set, setIndex) => {
            for (const field of spec.columns) {
                const value = fromInputText(field, set.values[field] ?? "", units)
                const message = fieldError(field, value, rules[field], units, spec.required.includes(field))
                if (message) errors[`${prefix}.sets[${setIndex}].${field}`] = message
            }
            // made can't be more than attempts.
            const made = fromInputText("made", set.values.made ?? "", units)
            const attempts = fromInputText("attempts", set.values.attempts ?? "", units)
            if (made != null && attempts != null && !Number.isNaN(made) && !Number.isNaN(attempts) && made > attempts) {
                errors[`${prefix}.sets[${setIndex}].made`] ??= "Can't be more than the attempts."
            }
        })
    })
    return errors
}

/** The first error to take focus, in screen order. */
export const firstErrorKey = (errors: DraftErrors): string | null => {
    const order = ["local_date", "started_at", "duration_seconds", "name", "notes", "exercises"]
    for (const name of order) if (errors[name]) return name
    const index = (name: string) => (name.match(/\d+/g) ?? []).map(Number)
    const rest = Object.keys(errors).sort((a, b) => {
        const [ai = 0, as = -1] = index(a)
        const [bi = 0, bs = -1] = index(b)
        return ai - bi || as - bs
    })
    return rest[0] ?? null
}

// ── Payloads ──────────────────────────────────────────────────

export const exercisesPayload = (draft: SessionDraft, catalog: Catalog | undefined, units: Units): SessionExercisePayload[] =>
    draft.exercises.map((exercise, order) => {
        const columns = columnsFor(catalog, exercise.measure)
        const row: SessionExercisePayload = {
            exercise_id: exercise.exerciseId,
            order,
            group: exercise.group,
            sets: exercise.sets.map((set, setOrder) => {
                const payload: SessionSetPayload = { order: setOrder }
                for (const field of columns) {
                    const value = fromInputText(field, set.values[field] ?? "", units)
                    if (value != null && !Number.isNaN(value)) payload[field] = value
                }
                if (exercise.perSide && (set.side === "left" || set.side === "right")) payload.side = set.side
                if (set.target) payload.target = { ...set.target }
                return payload
            }),
        }
        if (exercise.notes.trim()) row.notes = exercise.notes.trim()
        return row
    })

/**
 * The edit's PATCH. `started_at` goes only when the date or the time differs
 * from `seed` (the draft the editor opened with), read in `timeZone` (the
 * session's own): the slot is the start rounded down to 15 minutes, so
 * sending it untouched would move a start nobody changed.
 */
export const draftToPatch = (
    draft: SessionDraft,
    {
        catalog,
        units,
        exercisesChanged,
        seed,
        timeZone,
    }: {
        catalog: Catalog | undefined
        units: Units
        exercisesChanged: boolean
        seed?: Pick<SessionDraft, "date" | "time">
        timeZone?: string
    }
): SessionPatchPayload => {
    const patch: SessionPatchPayload = {
        name: draft.name.trim() || "Training",
        notes: draft.notes.trim(),
        feel: draft.feel,
        local_date: draft.date,
        duration_seconds: durationOf(draft),
    }
    if (seed && timeZone && (draft.date !== seed.date || draft.time !== seed.time)) {
        patch.started_at = instantFromLocal(draft.date, draft.time, timeZone).toISOString()
    }
    if (exercisesChanged) patch.exercises = exercisesPayload(draft, catalog, units)
    return patch
}

export const draftToLogPayload = (
    draft: SessionDraft,
    {
        catalog,
        units,
        timeZone,
        clientId = newSessionToken(),
        programDayId = null,
    }: {
        catalog: Catalog | undefined
        units: Units
        timeZone: string
        clientId?: string
        /** "Count this as Week 1 · Day 2": the day this log finishes. */
        programDayId?: string | null
    }
): SessionPayload => {
    const started = instantFromLocal(draft.date, draft.time, timeZone)
    const duration = durationOf(draft)
    const payload: SessionPayload = {
        client_id: clientId,
        routine_id: draft.routineId,
        name: draft.name.trim() || "Training",
        sport_id: draft.sportId,
        source: "logged",
        started_at: started.toISOString(),
        ended_at: new Date(started.getTime() + duration * 1000).toISOString(),
        duration_seconds: duration,
        local_date: draft.date,
        timezone: timeZone,
        exercises: exercisesPayload(draft, catalog, units),
    }
    if (draft.feel != null) payload.feel = draft.feel
    if (draft.notes.trim()) payload.notes = draft.notes.trim()
    if (programDayId) payload.program_day_id = programDayId
    return payload
}

/** The earliest date the picker offers. */
export const earliestDate = (today: string): string => addDays(today, -EDITOR_LIMITS.historyDays)
