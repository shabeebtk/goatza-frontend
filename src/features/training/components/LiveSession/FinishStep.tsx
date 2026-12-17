"use client"

/**
 * The finish step, inside /training/live: back returns to the session (one
 * history entry, useGuardedBack). The summary (computed here, the server's
 * replaces it after saving), the name, Start and End (a date and a time each,
 * pre-filled with the Start and Finish taps in the training zone; the
 * duration under them is read-only; the rules are finishTimes.ts), how it
 * felt, and notes. Save stays disabled while Start / End break a rule.
 *
 * "Save session" puts the session in the outbox FIRST, then sends it through
 * the runner's lock (sendNow), so it is never sent twice at once:
 * - saved (201 / 200) → the done screen with the server's answer;
 * - refused (a 4xx other than 401 / 408 / 429) → the sentence shows here, the
 *   outbox lets go of it, and the session stays to be fixed;
 * - anything else → the done screen with "Saved on this phone": the outbox
 *   keeps retrying it.
 */

import { useState } from "react"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import { Button } from "@/shared/components/ui"
import { useGuardedBack } from "@/shared/hooks/useGuardedBack"
import { useVisualViewport } from "@/shared/hooks/useVisualViewport"
import { settleViewport } from "@/shared/utils/settleViewport"
import { useAuthStore } from "@/store/auth.store"

import { useNow } from "../../hooks/useNow"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { computeLocalStats } from "../../stats"
import { buildSessionPayload, type LiveSession } from "../../store/liveSessionLogic"
import { useOutboxStore } from "../../store/outbox.store"
import { sendNow } from "../../store/outboxSync"
import type { SessionSaved } from "../../types"
import { formatDuration, formatHighlight, plural } from "../../utils/format"
import { localDateIn, trainingTimeZone } from "../../utils/localDate"
import type { LocalSummary } from "../SessionDone/SessionDone"
import { earliestStartDate, prefillFinishTimes, resolveFinishTimes, type FinishTimes } from "./finishTimes"
import styles from "./LiveSession.module.css"

const NOTES_MAX = 1000

// The exact time for the check at the Save tap. Read through a module-level
// function: the React Compiler's purity rule flags a bare Date.now() anywhere
// in the component, even inside an event handler that never runs in render.
const clockNow = () => Date.now()

export const FEELS = [
    { value: 1, label: "Rough", icon: "mdi:emoticon-sick-outline" },
    { value: 2, label: "Tough", icon: "mdi:emoticon-confused-outline" },
    { value: 3, label: "OK", icon: "mdi:emoticon-neutral-outline" },
    { value: 4, label: "Good", icon: "mdi:emoticon-happy-outline" },
    { value: 5, label: "Great", icon: "mdi:emoticon-excited-outline" },
] as const

export type FinishResult = { saved: SessionSaved | null; local: LocalSummary }

export default function FinishStep({
    session,
    finishedAt,
    onBack,
    onDone,
}: {
    session: LiveSession
    finishedAt: number
    onBack: () => void
    onDone: (result: FinishResult) => void
}) {
    useVisualViewport()
    const qc = useQueryClient()
    const userId = useAuthStore((s) => s.user?.id ?? null)
    const { units, settings } = useTrainingUnits()

    const timeZone = trainingTimeZone(settings)
    // Re-checked every 30 s, so "in the future" / "2 days ago" stay true on a
    // screen left open; save checks again with the exact time.
    const now = useNow(30_000)

    const [name, setName] = useState(session.name)
    // The boxes, what they were pre-filled with, and the zone they are read
    // in. The training settings may land after the first render: while the
    // player hasn't touched a box, a new zone pre-fills them again (adjusted
    // while rendering, not in an effect); once touched, they keep their zone.
    const [when, setWhen] = useState(() => {
        const initial = prefillFinishTimes(session.startedAt, finishedAt, timeZone)
        return { zone: timeZone, initial, times: initial }
    })
    if (when.zone !== timeZone && when.times === when.initial) {
        const initial = prefillFinishTimes(session.startedAt, finishedAt, timeZone)
        setWhen({ zone: timeZone, initial, times: initial })
    }
    const setTime = (key: keyof FinishTimes, value: string) =>
        setWhen((prev) => ({ ...prev, times: { ...prev.times, [key]: value } }))
    const [feel, setFeel] = useState<number | null>(null)
    const [notes, setNotes] = useState("")
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const { guard, close } = useGuardedBack(onBack, () => saving)

    const stats = computeLocalStats(
        session.exercises.map((exercise) => ({
            measure: exercise.measure,
            categoryKey: exercise.categoryKey,
            sets: exercise.sets.filter((set) => set.done).map((set) => set.values),
        }))
    )
    const highlight = formatHighlight(stats.highlight, units)

    const resolve = (at: number) =>
        resolveFinishTimes({
            times: when.times,
            initial: when.initial,
            startedAt: session.startedAt,
            finishedAt,
            timeZone: when.zone,
            now: at,
        })
    const resolved = resolve(now)
    const invalid = !resolved.valid

    const save = async () => {
        if (saving || !userId) return
        // Checked again at the tap: `now` may be 30 s old.
        const final = resolve(clockNow())
        if (!final.valid || final.startedAt == null || final.endedAt == null) return
        setSaving(true)
        setError(null)
        void settleViewport()
        const payload = buildSessionPayload(session, final.endedAt, {
            name,
            durationSeconds: final.durationSeconds,
            timeZone: when.zone,
            startedAt: final.startedAt,
            feel,
            notes: notes.slice(0, NOTES_MAX),
        })
        const local: LocalSummary = {
            name: payload.name,
            localDate: payload.local_date,
            durationSeconds: payload.duration_seconds,
            stats,
        }
        useOutboxStore.getState().add(userId, payload)
        const outcome = await sendNow(payload.client_id, qc)
        if (outcome.kind === "refused") {
            setSaving(false)
            setError(outcome.message)
            return
        }
        onDone({ saved: outcome.kind === "saved" ? outcome.saved : null, local })
    }

    return (
        <div className={styles.finish}>
            {guard}
            <header className={styles.topBar}>
                <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Back to the session"
                    disabled={saving}
                    onClick={() => {
                        void settleViewport()
                        close()
                    }}
                >
                    <Icon icon="mdi:arrow-left" width={24} height={24} />
                </button>
                <h1 className={styles.topTitle}>Finish session</h1>
                <span className={styles.topSpacer} />
            </header>

            <div className={styles.finishBody}>
                <dl className={styles.summary}>
                    <div>
                        <dt>Exercises</dt>
                        <dd>{stats.exercises}</dd>
                    </div>
                    <div>
                        <dt>{plural(stats.sets, "Set")}</dt>
                        <dd>{stats.sets}</dd>
                    </div>
                    {highlight && (
                        <div data-wide="">
                            <dt>Highlight</dt>
                            <dd>{highlight}</dd>
                        </div>
                    )}
                </dl>

                <label className={styles.sheetField} htmlFor="finish-name">
                    <span className={styles.sheetLabel}>Name</span>
                    <input
                        id="finish-name"
                        className={styles.sheetInput}
                        value={name}
                        maxLength={80}
                        onChange={(event) => setName(event.target.value)}
                    />
                </label>

                <WhenField
                    id="finish-start"
                    legend="Start"
                    date={when.times.startDate}
                    time={when.times.startTime}
                    minDate={earliestStartDate(when.zone, now)}
                    maxDate={localDateIn(when.zone, now)}
                    error={resolved.errors.start}
                    disabled={saving}
                    onDate={(value) => setTime("startDate", value)}
                    onTime={(value) => setTime("startTime", value)}
                />
                <WhenField
                    id="finish-end"
                    legend="End"
                    date={when.times.endDate}
                    time={when.times.endTime}
                    minDate={earliestStartDate(when.zone, now)}
                    maxDate={localDateIn(when.zone, now)}
                    error={resolved.errors.end}
                    disabled={saving}
                    onDate={(value) => setTime("endDate", value)}
                    onTime={(value) => setTime("endTime", value)}
                />
                <p className={styles.whenDuration} aria-live="polite">
                    <span className={styles.sheetLabel}>Duration</span>
                    <span className={styles.whenDurationValue}>
                        {resolved.valid ? formatDuration(resolved.durationSeconds) : "—"}
                    </span>
                </p>

                <fieldset className={styles.sheetField}>
                    <legend className={styles.sheetLabel}>How did it feel?</legend>
                    <div className={styles.feels} role="radiogroup" aria-label="How did it feel?">
                        {FEELS.map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={feel === option.value}
                                className={styles.feel}
                                onClick={() => setFeel(feel === option.value ? null : option.value)}
                            >
                                <Icon icon={option.icon} width={26} height={26} aria-hidden="true" />
                                {option.label}
                            </button>
                        ))}
                    </div>
                </fieldset>

                <label className={styles.sheetField} htmlFor="finish-notes">
                    <span className={styles.sheetLabel}>Notes</span>
                    <textarea
                        id="finish-notes"
                        className={styles.sheetTextarea}
                        value={notes}
                        maxLength={NOTES_MAX}
                        rows={4}
                        placeholder="How it went, what to work on"
                        onChange={(event) => setNotes(event.target.value)}
                    />
                    <span className={styles.counter}>
                        {notes.length}/{NOTES_MAX}
                    </span>
                </label>

                {error && (
                    <p className={styles.errorBanner} role="alert">
                        <Icon icon="mdi:alert-circle-outline" width={20} height={20} aria-hidden="true" />
                        {error}
                    </p>
                )}
            </div>

            <footer className={styles.finishFooter}>
                <Button fullWidth size="lg" loading={saving} disabled={invalid} onClick={() => void save()}>
                    Save session
                </Button>
            </footer>
        </div>
    )
}

/** One of Start / End: the native date and time inputs (as the match diary uses), and its error. */
function WhenField({
    id,
    legend,
    date,
    time,
    minDate,
    maxDate,
    error,
    disabled,
    onDate,
    onTime,
}: {
    id: string
    legend: string
    date: string
    time: string
    minDate: string
    maxDate: string
    error: string | null
    disabled: boolean
    onDate: (value: string) => void
    onTime: (value: string) => void
}) {
    const errorId = `${id}-error`
    return (
        <fieldset className={styles.sheetField}>
            <legend className={styles.sheetLabel}>{legend}</legend>
            <div className={styles.when}>
                <input
                    id={`${id}-date`}
                    type="date"
                    className={`${styles.sheetInput} ${styles.whenDate}`}
                    value={date}
                    min={minDate}
                    max={maxDate}
                    disabled={disabled}
                    aria-label={`${legend} date`}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    onChange={(event) => onDate(event.target.value)}
                />
                <input
                    id={`${id}-time`}
                    type="time"
                    className={`${styles.sheetInput} ${styles.whenTime}`}
                    value={time}
                    disabled={disabled}
                    aria-label={`${legend} time`}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    onChange={(event) => onTime(event.target.value)}
                />
            </div>
            {error && (
                <span id={errorId} className={styles.fieldError}>
                    {error}
                </span>
            )}
        </fieldset>
    )
}
