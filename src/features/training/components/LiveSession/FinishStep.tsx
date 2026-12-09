"use client"

/**
 * The finish step, inside /training/live: back returns to the session (one
 * history entry, useGuardedBack). The summary (computed here, the server's
 * replaces it after saving), the name, the duration (at most the elapsed
 * time + 1 min), how it felt, and notes.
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

import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { computeLocalStats } from "../../stats"
import { buildSessionPayload, type LiveSession } from "../../store/liveSessionLogic"
import { useOutboxStore } from "../../store/outbox.store"
import { sendNow } from "../../store/outboxSync"
import type { SessionSaved } from "../../types"
import { formatHighlight, plural } from "../../utils/format"
import { trainingTimeZone } from "../../utils/localDate"
import type { LocalSummary } from "../SessionDone/SessionDone"
import styles from "./LiveSession.module.css"

const NOTES_MAX = 1000
const DURATION_MAX_SECONDS = 43_200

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

    const elapsed = Math.max(0, Math.round((finishedAt - session.startedAt) / 1000))
    const maxSeconds = Math.min(elapsed + 60, DURATION_MAX_SECONDS)

    const [name, setName] = useState(session.name)
    const [hours, setHours] = useState(String(Math.floor(Math.min(elapsed, maxSeconds) / 3600)))
    const [minutes, setMinutes] = useState(String(Math.floor((Math.min(elapsed, maxSeconds) % 3600) / 60)))
    const [durationEdited, setDurationEdited] = useState(false)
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

    const typedSeconds = (Number(hours) || 0) * 3600 + (Number(minutes) || 0) * 60
    const durationSeconds = durationEdited ? typedSeconds : Math.min(elapsed, maxSeconds)
    const durationError =
        durationEdited && (typedSeconds <= 0 || typedSeconds > maxSeconds)
            ? typedSeconds <= 0
                ? "Enter how long you trained."
                : "That's longer than this session has run."
            : null

    const save = async () => {
        if (saving || durationError || !userId) return
        setSaving(true)
        setError(null)
        void settleViewport()
        const timeZone = trainingTimeZone(settings)
        const payload = buildSessionPayload(session, finishedAt, {
            name,
            durationSeconds,
            timeZone,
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

                <fieldset className={styles.sheetField}>
                    <legend className={styles.sheetLabel}>Duration</legend>
                    <div className={styles.duration}>
                        <label className={styles.durationPart}>
                            <input
                                className={styles.sheetInput}
                                inputMode="numeric"
                                value={hours}
                                aria-label="Hours"
                                aria-invalid={durationError ? true : undefined}
                                onChange={(event) => {
                                    setHours(event.target.value.replace(/\D/g, "").slice(0, 2))
                                    setDurationEdited(true)
                                }}
                            />
                            <span>h</span>
                        </label>
                        <label className={styles.durationPart}>
                            <input
                                className={styles.sheetInput}
                                inputMode="numeric"
                                value={minutes}
                                aria-label="Minutes"
                                aria-invalid={durationError ? true : undefined}
                                onChange={(event) => {
                                    const value = event.target.value.replace(/\D/g, "").slice(0, 2)
                                    setMinutes(Number(value) > 59 ? "59" : value)
                                    setDurationEdited(true)
                                }}
                            />
                            <span>min</span>
                        </label>
                    </div>
                    {durationError ? (
                        <span className={styles.fieldError}>{durationError}</span>
                    ) : (
                        <span className={styles.counter}>You can shorten it if you forgot to finish.</span>
                    )}
                </fieldset>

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
                <Button fullWidth size="lg" loading={saving} disabled={Boolean(durationError)} onClick={() => void save()}>
                    Save session
                </Button>
            </footer>
        </div>
    )
}
