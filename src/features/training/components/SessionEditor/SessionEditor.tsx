"use client"

/**
 * The session editor, a focused screen with two uses:
 *
 * - `mode="edit"` (/training/history/[id]/edit): a saved session's date,
 *   start time, duration, name, feel, notes and sets. A session may be made
 *   longer or moved (corrections after the fact): the server sets ended_at =
 *   start + duration. Save PATCHes (started_at only when the date or time
 *   changed, read in the session's own zone; the exercises only when they
 *   changed: a full replacement), then replaces the editor with the session
 *   page and toasts "Session updated" (or "Badge earned: …" when the edit
 *   earned one).
 * - `mode="log"` (/training/log): a session trained without the app. The
 *   date (last 365 days), a start time in 15-minute slots, the duration,
 *   optionally a routine as the starting point. Save goes through the outbox
 *   like a live session, with source "logged", so a weak connection loses
 *   nothing; then the done screen. While a program is being followed, "Count
 *   this as Week 1 · Day 2" (off by default) sends that day's program_day_id,
 *   and offers to fill an empty draft from the day's routine.
 *
 * The rules are sessionDraft.ts. A server refusal names its field
 * ("exercises[2].sets[0].count") and lands on that box. Back with changes
 * asks "Discard changes?" (useGuardedBack, mounted while dirty).
 */

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import { Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import Select from "@/shared/components/ui/Select/Select"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { navigateAwayFromOverlays } from "@/shared/hooks/useBackToClose"
import { useGuardedBack } from "@/shared/hooks/useGuardedBack"
import { hasInAppHistory } from "@/shared/hooks/useSmartBack"
import { settleViewport } from "@/shared/utils/settleViewport"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { useAuthStore } from "@/store/auth.store"
import { badgeToastTitle } from "@/features/badges/badgeFormat"
import { challengeToastLine } from "@/features/badges/challengeFormat"
import { useMarkBadgesSeen } from "@/features/badges/hooks/useBadges"

import {
    trainingKeys,
    useRoutines,
    useSession,
    useTrainingCatalog,
    useTrainingHome,
    useUpdateSession,
} from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { fetchRoutineApi } from "../../services/training.api"
import { computeLocalStats } from "../../stats"
import { useOutboxStore } from "../../store/outbox.store"
import { sendNow } from "../../store/outboxSync"
import { getTrainingErrorMessage, isPlanRefusal, trainingFieldErrors } from "../../trainingErrors"
import { isLockedSession, SET_FIELDS, type ExerciseItem, type SessionDetail, type SessionSaved, type SetField, type SetValues } from "../../types"
import { fromInputText } from "../../utils/fieldInput"
import { plural } from "../../utils/format"
import { trainingTimeZone } from "../../utils/localDate"
import { programDayLabel } from "../../utils/programs"
import { RetryState } from "../Controls/Controls"
import ExercisePicker from "../ExercisePicker/ExercisePicker"
import { FEELS } from "../LiveSession/FinishStep"
import SessionDone, { type LocalSummary } from "../SessionDone/SessionDone"
import ShareSessionButton from "../TrainingShareSheet/ShareSessionButton"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import EditorExerciseCard, { editorFieldId } from "./EditorExerciseCard"
import {
    EDITOR_LIMITS,
    TIME_SLOTS,
    addSetTo,
    draftFromRoutine,
    draftFromSession,
    draftToLogPayload,
    draftToPatch,
    earliestDate,
    emptyDraft,
    exerciseFromPick,
    firstErrorKey,
    setRoomError,
    slotLabel,
    validateSessionDraft,
    type DraftErrors,
    type EditorExercise,
    type SessionDraft,
} from "./sessionDraft"
import styles from "./SessionEditor.module.css"

type Props = { mode: "edit"; sessionId: string } | { mode: "log" }

const TIME_OPTIONS = TIME_SLOTS.map((slot) => ({ value: slot, label: slotLabel(slot) }))

export default function SessionEditor(props: Props) {
    const sessionId = props.mode === "edit" ? props.sessionId : null
    const session = useSession(sessionId)
    const router = useRouter()

    if (props.mode === "log") return <EditorForm mode="log" session={null} />

    const fallback = `/training/history/${props.sessionId}`
    const header = (
        <header className={styles.header}>
            <div className={styles.headerRow}>
                <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Back"
                    onClick={() => (hasInAppHistory() ? router.back() : router.replace(fallback))}
                >
                    <Icon icon="mdi:arrow-left" width={24} height={24} />
                </button>
                <h1 className={styles.title}>Edit session</h1>
            </div>
        </header>
    )

    if (session.isPending || (session.isError && !session.data)) {
        return (
            <div className={styles.screen}>
                {header}
                <div className={styles.body}>
                    {session.isError ? (
                        <RetryState
                            message={getTrainingErrorMessage(session.error, "Couldn't load this session.")}
                            onRetry={() => void session.refetch()}
                        />
                    ) : (
                        <div className={styles.skeleton} aria-busy="true" />
                    )}
                </div>
            </div>
        )
    }
    if (isLockedSession(session.data)) {
        return (
            <div className={styles.screen}>
                {header}
                <div className={styles.body}>
                    <RetryState message="This session is older than your history. See it again with Pro." icon="mdi:lock-outline" />
                </div>
            </div>
        )
    }
    return <EditorForm mode="edit" session={session.data} />
}

function parsedValues(values: Partial<Record<SetField, string>>, units: Parameters<typeof fromInputText>[2]): Partial<SetValues> {
    const out: Partial<SetValues> = {}
    for (const field of SET_FIELDS) {
        const value = fromInputText(field, values[field] ?? "", units)
        if (value != null && !Number.isNaN(value)) out[field] = value
    }
    return out
}

function EditorForm({ mode, session }: { mode: "edit" | "log"; session: SessionDetail | null }) {
    const router = useRouter()
    const qc = useQueryClient()
    const { show } = useToast()
    const userId = useAuthStore((s) => s.user?.id ?? null)
    const { data: catalog } = useTrainingCatalog()
    const { units, today, settings } = useTrainingUnits()
    const timeZone = trainingTimeZone(settings)
    const update = useUpdateSession()
    const { mutate: markBadgesSeen } = useMarkBadgesSeen()

    const [edited, setEdited] = useState<SessionDraft | null>(null)
    const [exercisesChanged, setExercisesChanged] = useState(false)
    const [errors, setErrors] = useState<DraftErrors>({})
    const [banner, setBanner] = useState<string | null>(null)
    const [sheet, setSheet] = useState<"picker" | "routines" | null>(null)
    const [askDiscard, setAskDiscard] = useState(false)
    const [logging, setLogging] = useState(false)
    const [done, setDone] = useState<{ saved: SessionSaved | null; local: LocalSummary } | null>(null)
    const [routineBusy, setRoutineBusy] = useState<string | null>(null)
    const [countDay, setCountDay] = useState(false)

    // The program being followed, and the day a log may count as (log mode only).
    const home = useTrainingHome({ enabled: mode === "log" })
    const followed = mode === "log" ? home.data?.program ?? null : null
    const programDay = followed && followed.status === "active" ? followed.current_day : null
    const dayRoutine = programDay ? followed?.routine ?? null : null

    const seed = useMemo(
        () => (session ? draftFromSession(session, units) : emptyDraft({ today, timeZone })),
        [session, units, today, timeZone]
    )
    const draft = edited ?? seed
    const dirty = edited !== null
    const saving = update.isPending || logging

    // An edit keeps the zone the session was logged in; a new log uses the training zone.
    const draftZone = session ? session.timezone : timeZone

    const fallback = session ? `/training/history/${session.id}` : "/training"
    const leave = () => {
        if (hasInAppHistory()) router.back()
        else router.replace(fallback)
    }
    const { guard, close } = useGuardedBack(leave, () => {
        if (saving) return true
        setAskDiscard(true)
        return true
    }, { settleFirst: true })

    const change = (patch: Partial<SessionDraft>, clear: string[] = []) => {
        setEdited({ ...draft, ...patch })
        if (clear.length) {
            setErrors((current) => {
                const next = { ...current }
                for (const name of clear) delete next[name]
                return next
            })
        }
    }

    const changeExercises = (exercises: EditorExercise[], options: { keepErrors?: boolean } = {}) => {
        setEdited({ ...draft, exercises })
        setExercisesChanged(true)
        // Rows may have moved: their errors' indexes no longer hold.
        if (!options.keepErrors) {
            setErrors((current) =>
                Object.fromEntries(Object.entries(current).filter(([name]) => name !== "exercises" && !name.startsWith("exercises[")))
            )
        }
    }

    const setValue = (exerciseKey: string, setKey: string, field: SetField, text: string) => {
        const index = draft.exercises.findIndex((row) => row.key === exerciseKey)
        const setIndex = draft.exercises[index]?.sets.findIndex((row) => row.key === setKey) ?? -1
        changeExercises(
            draft.exercises.map((exercise) =>
                exercise.key !== exerciseKey
                    ? exercise
                    : {
                          ...exercise,
                          sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, values: { ...set.values, [field]: text } } : set)),
                      }
            ),
            { keepErrors: true }
        )
        setErrors((current) => {
            const next = { ...current }
            delete next[`exercises[${index}].sets[${setIndex}].${field}`]
            return next
        })
    }

    const addPicked = (items: ExerciseItem[]) => {
        const room = EDITOR_LIMITS.exercises - draft.exercises.length
        changeExercises([...draft.exercises, ...items.slice(0, room).map(exerciseFromPick)])
    }

    const pickRoutine = async (routineId: string) => {
        if (routineBusy) return
        setRoutineBusy(routineId)
        try {
            const routine = await qc.fetchQuery({
                queryKey: trainingKeys.routine(routineId),
                queryFn: () => fetchRoutineApi(routineId),
                staleTime: 0,
            })
            const next = draftFromRoutine(draft, routine)
            setEdited(next)
            setExercisesChanged(true)
            setErrors({})
            setSheet(null)
            const skipped = routine.items.length - next.exercises.length
            if (skipped > 0) {
                show({ title: `${skipped} ${plural(skipped, "exercise")} from this routine ${skipped === 1 ? "isn't" : "aren't"} available.`, variant: "warning" })
            }
        } catch (error) {
            show({ title: getTrainingErrorMessage(error, "Couldn't open this routine."), variant: "error" })
        } finally {
            setRoutineBusy(null)
        }
    }

    const focusError = (found: DraftErrors) => {
        const name = firstErrorKey(found)
        if (!name) return
        requestAnimationFrame(() => {
            const exerciseKey = name.match(/^exercises\[\d+\]/)?.[0]
            const el =
                document.getElementById(editorFieldId(name)) ??
                (exerciseKey ? document.getElementById(editorFieldId(exerciseKey)) : null)
            el?.scrollIntoView({ block: "center", behavior: "smooth" })
            if (el instanceof HTMLElement) el.focus({ preventScroll: true })
        })
    }

    const applyServerErrors = (fields: Record<string, string>, message: string) => {
        if (Object.keys(fields).length) {
            setErrors(fields)
            focusError(fields)
            // A field with no box here still says something.
            const shown = Object.keys(fields).some((name) => document.getElementById(editorFieldId(name)))
            setBanner(shown ? null : Object.values(fields)[0] ?? message)
            return
        }
        setBanner(message)
    }

    const save = async () => {
        if (saving) return
        setBanner(null)
        const found = validateSessionDraft(draft, {
            mode,
            catalog,
            units,
            today,
            timeZone: draftZone,
            exercisesChanged,
        })
        setErrors(found)
        if (Object.keys(found).length) {
            focusError(found)
            return
        }
        void settleViewport()

        if (mode === "edit" && session) {
            update.mutate(
                { id: session.id, body: draftToPatch(draft, { catalog, units, exercisesChanged, seed, timeZone: session.timezone }) },
                {
                    onSuccess: (answer) => {
                        // An edit can earn a badge (more sets, a longer session)
                        // and complete a challenge: ONE toast says so, and the
                        // badges are marked seen so /badges doesn't celebrate
                        // them again. A challenge whose badge isn't in the
                        // answer still gets its own line as the title.
                        const earned = answer.new_badges
                        const challengeLine = challengeToastLine(answer.challenges)
                        if (earned.length > 0) {
                            show({
                                title: badgeToastTitle(earned),
                                message: challengeLine ? `${challengeLine} · Session updated` : "Session updated",
                                variant: "success",
                            })
                            markBadgesSeen(earned.map((badge) => badge.key))
                        } else if (challengeLine) {
                            show({ title: challengeLine, message: "Session updated", variant: "success" })
                        } else {
                            show({ title: "Session updated", variant: "success" })
                        }
                        navigateAwayFromOverlays(`/training/history/${session.id}`, { push: (href) => router.replace(href) })
                    },
                    onError: (error) => {
                        if (isPlanRefusal(error)) return
                        applyServerErrors(trainingFieldErrors(error), getTrainingErrorMessage(error, "Couldn't save this session."))
                    },
                }
            )
            return
        }

        if (!userId) return
        setLogging(true)
        const payload = draftToLogPayload(draft, {
            catalog,
            units,
            timeZone,
            programDayId: countDay && programDay ? programDay.id : null,
        })
        const local: LocalSummary = {
            name: payload.name,
            localDate: payload.local_date,
            durationSeconds: payload.duration_seconds,
            stats: computeLocalStats(
                draft.exercises.map((exercise) => ({
                    measure: exercise.measure,
                    categoryKey: exercise.categoryKey,
                    sets: exercise.sets.map((set) => parsedValues(set.values, units)),
                }))
            ),
        }
        useOutboxStore.getState().add(userId, payload)
        const outcome = await sendNow(payload.client_id, qc)
        setLogging(false)
        if (outcome.kind === "refused") {
            applyServerErrors(outcome.fields, outcome.message)
            return
        }
        setDone({ saved: outcome.kind === "saved" ? outcome.saved : null, local })
    }

    if (done) {
        return (
            <SessionDone
                saved={done.saved}
                local={done.local}
                shareSlot={
                    done.saved ? (
                        <ShareSessionButton sessionId={done.saved.session.id} localDate={done.saved.session.local_date} />
                    ) : undefined
                }
            />
        )
    }

    const durationError = errors.duration_seconds
    const dateError = errors.local_date
    const timeError = errors.started_at

    return (
        <div className={styles.screen}>
            {dirty && guard}
            <header className={styles.header}>
                <div className={styles.headerRow}>
                    <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label="Back"
                        disabled={saving}
                        onClick={() => {
                            if (dirty) setAskDiscard(true)
                            else leave()
                        }}
                    >
                        <Icon icon="mdi:arrow-left" width={24} height={24} />
                    </button>
                    <h1 className={styles.title}>{mode === "edit" ? "Edit session" : "Log a session"}</h1>
                </div>
            </header>

            <div className={styles.body}>
                <section className={styles.card} aria-label="When">
                    <div className={styles.row}>
                        <label className={styles.field} htmlFor={editorFieldId("local_date")}>
                            <span className={styles.label}>Date</span>
                            <input
                                id={editorFieldId("local_date")}
                                type="date"
                                className={styles.input}
                                value={draft.date}
                                min={earliestDate(today)}
                                max={today}
                                aria-invalid={dateError ? true : undefined}
                                aria-describedby={dateError ? `${editorFieldId("local_date")}-error` : undefined}
                                onChange={(event) => change({ date: event.target.value }, ["local_date", "started_at"])}
                            />
                            {dateError && (
                                <span id={`${editorFieldId("local_date")}-error`} className={styles.error}>
                                    {dateError}
                                </span>
                            )}
                        </label>
                        <div className={styles.field} id={editorFieldId("started_at")} tabIndex={-1}>
                            <Select
                                label="Start time"
                                options={TIME_OPTIONS}
                                value={draft.time}
                                searchable={false}
                                error={timeError}
                                onChange={(value) => change({ time: value }, ["started_at"])}
                            />
                        </div>
                    </div>

                    <fieldset className={styles.field} id={editorFieldId("duration_seconds")} tabIndex={-1}>
                        <legend className={styles.label}>Duration</legend>
                        <div className={styles.duration}>
                            <label className={styles.durationPart}>
                                <input
                                    className={styles.input}
                                    data-size="number"
                                    inputMode="numeric"
                                    value={draft.hours}
                                    aria-label="Hours"
                                    aria-invalid={durationError ? true : undefined}
                                    onChange={(event) => change({ hours: event.target.value.replace(/\D/g, "").slice(0, 2) }, ["duration_seconds"])}
                                />
                                <span>h</span>
                            </label>
                            <label className={styles.durationPart}>
                                <input
                                    className={styles.input}
                                    data-size="number"
                                    inputMode="numeric"
                                    value={draft.minutes}
                                    aria-label="Minutes"
                                    aria-invalid={durationError ? true : undefined}
                                    onChange={(event) => {
                                        const value = event.target.value.replace(/\D/g, "").slice(0, 2)
                                        change({ minutes: Number(value) > 59 ? "59" : value }, ["duration_seconds"])
                                    }}
                                />
                                <span>min</span>
                            </label>
                        </div>
                        {durationError && <span className={styles.error}>{durationError}</span>}
                    </fieldset>
                </section>

                {programDay && (
                    <section className={styles.card} aria-label="Program">
                        <label className={styles.toggleRow}>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={countDay}
                                disabled={saving}
                                onChange={(event) => setCountDay(event.target.checked)}
                            />
                            <span className={styles.toggleText}>
                                Count this as {programDayLabel(programDay)}
                                {(programDay.title || dayRoutine?.name) && `: ${programDay.title || dayRoutine?.name}`}
                                <span className={styles.muted}>{followed?.name}</span>
                            </span>
                        </label>
                        {countDay && dayRoutine && draft.exercises.length === 0 && (
                            <button
                                type="button"
                                className={styles.linkBtn}
                                data-align="start"
                                disabled={routineBusy !== null}
                                aria-busy={routineBusy === dayRoutine.id}
                                onClick={() => void pickRoutine(dayRoutine.id)}
                            >
                                Fill from this day&apos;s routine
                            </button>
                        )}
                    </section>
                )}

                <section className={styles.card} aria-label="About the session">
                    <label className={styles.field} htmlFor={editorFieldId("name")}>
                        <span className={styles.label}>Name</span>
                        <input
                            id={editorFieldId("name")}
                            className={styles.input}
                            value={draft.name}
                            maxLength={EDITOR_LIMITS.nameMax}
                            aria-invalid={errors.name ? true : undefined}
                            onChange={(event) => change({ name: event.target.value }, ["name"])}
                        />
                        {errors.name && <span className={styles.error}>{errors.name}</span>}
                    </label>

                    <fieldset className={styles.field}>
                        <legend className={styles.label}>How did it feel?</legend>
                        <div className={styles.feels} role="radiogroup" aria-label="How did it feel?">
                            {FEELS.map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={draft.feel === option.value}
                                    className={styles.feel}
                                    onClick={() => change({ feel: draft.feel === option.value ? null : option.value })}
                                >
                                    <Icon icon={option.icon} width={24} height={24} aria-hidden="true" />
                                    {option.label}
                                </button>
                            ))}
                        </div>
                    </fieldset>

                    <label className={styles.field} htmlFor={editorFieldId("notes")}>
                        <span className={styles.label}>Notes</span>
                        <textarea
                            id={editorFieldId("notes")}
                            className={styles.textarea}
                            value={draft.notes}
                            rows={3}
                            maxLength={EDITOR_LIMITS.notesMax}
                            placeholder="How it went, what to work on"
                            onChange={(event) => change({ notes: event.target.value }, ["notes"])}
                        />
                        <span className={styles.counter}>
                            {draft.notes.length}/{EDITOR_LIMITS.notesMax}
                        </span>
                    </label>
                </section>

                <section className={styles.exercises} aria-labelledby="editor-exercises">
                    <div className={styles.exercisesHead}>
                        <h2 id="editor-exercises" className={styles.sectionTitle}>
                            Exercises
                        </h2>
                        {mode === "log" && draft.exercises.length === 0 && (
                            <button type="button" className={styles.linkBtn} onClick={() => setSheet("routines")}>
                                From a routine
                            </button>
                        )}
                    </div>
                    {errors.exercises && (
                        <p id={editorFieldId("exercises")} className={styles.error} role="alert" tabIndex={-1}>
                            {errors.exercises}
                        </p>
                    )}

                    {draft.exercises.map((exercise, index) => (
                        <EditorExerciseCard
                            key={exercise.key}
                            exercise={exercise}
                            index={index}
                            catalog={catalog}
                            units={units}
                            errors={errors}
                            onValue={(setKey, field, text) => setValue(exercise.key, setKey, field, text)}
                            onAddSet={() => {
                                const problem = setRoomError(draft.exercises, exercise)
                                if (problem) {
                                    show({ title: problem, variant: "error" })
                                    return
                                }
                                changeExercises(draft.exercises.map((row) => (row.key === exercise.key ? addSetTo(row) : row)))
                            }}
                            onRemoveSet={(setKey) =>
                                changeExercises(
                                    draft.exercises.map((row) =>
                                        row.key === exercise.key ? { ...row, sets: row.sets.filter((set) => set.key !== setKey) } : row
                                    )
                                )
                            }
                            onRemove={() => changeExercises(draft.exercises.filter((row) => row.key !== exercise.key))}
                        />
                    ))}

                    <Button
                        variant="outline"
                        fullWidth
                        leftIcon={<Icon icon="mdi:plus" width={20} height={20} />}
                        disabled={draft.exercises.length >= EDITOR_LIMITS.exercises}
                        onClick={() => setSheet("picker")}
                    >
                        Add exercise
                    </Button>
                </section>

                {banner && (
                    <p className={styles.banner} role="alert">
                        <Icon icon="mdi:alert-circle-outline" width={20} height={20} aria-hidden="true" />
                        {banner}
                    </p>
                )}
            </div>

            <footer className={styles.footer}>
                <Button fullWidth size="lg" loading={saving} onClick={() => void save()}>
                    {mode === "edit" ? "Save changes" : "Save session"}
                </Button>
            </footer>

            <OverlayPresence>
                {sheet === "picker" && (
                    <ExercisePicker
                        room={EDITOR_LIMITS.exercises - draft.exercises.length}
                        max={EDITOR_LIMITS.exercises}
                        onPick={addPicked}
                        onClose={() => setSheet(null)}
                    />
                )}
            </OverlayPresence>
            <OverlayPresence>
                {sheet === "routines" && (
                    <RoutineChooser busyId={routineBusy} onPick={(id) => void pickRoutine(id)} onClose={() => setSheet(null)} />
                )}
            </OverlayPresence>

            <ConfirmDialog
                open={askDiscard}
                title="Discard changes?"
                message="What you changed here won't be saved."
                confirmLabel="Discard"
                cancelLabel="Keep editing"
                tone="danger"
                onConfirm={() => {
                    setAskDiscard(false)
                    void settleViewport()
                    if (dirty) close()
                    else leave()
                }}
                onCancel={() => setAskDiscard(false)}
            />
        </div>
    )
}

/** "From a routine": the player's routines, then Goatza's (logging is never gated). */
function RoutineChooser({ busyId, onPick, onClose }: { busyId: string | null; onPick: (id: string) => void; onClose: () => void }) {
    const mine = useRoutines("mine")
    const official = useRoutines("official")
    const groups = [
        { title: "Your routines", rows: mine.data ?? [] },
        { title: "Goatza routines", rows: official.data ?? [] },
    ].filter((group) => group.rows.length > 0)
    const pending = mine.isPending || official.isPending

    return (
        <TrainingSheet title="Start from a routine" onClose={onClose} size="full">
            {() => (
                <div className={styles.routineList}>
                    {pending ? (
                        <div className={styles.skeleton} aria-busy="true" />
                    ) : groups.length === 0 ? (
                        <p className={styles.muted}>You don&apos;t have any routines yet.</p>
                    ) : (
                        groups.map((group) => (
                            <section key={group.title} className={styles.routineGroup}>
                                <h3 className={styles.routineGroupTitle}>{group.title}</h3>
                                <ul>
                                    {group.rows.map((routine) => (
                                        <li key={routine.id}>
                                            <button
                                                type="button"
                                                className={styles.routineRow}
                                                disabled={busyId !== null}
                                                aria-busy={busyId === routine.id}
                                                onClick={() => onPick(routine.id)}
                                            >
                                                <span className={styles.routineName}>{routine.name}</span>
                                                <span className={styles.muted}>
                                                    {routine.exercises_count} {plural(routine.exercises_count, "exercise")}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))
                    )}
                </div>
            )}
        </TrainingSheet>
    )
}
