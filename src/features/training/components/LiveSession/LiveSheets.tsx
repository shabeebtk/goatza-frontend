"use client"

/** The live screen's small sheets: how to, an exercise's options, rename. */

import { useState } from "react"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import { settleViewport } from "@/shared/utils/settleViewport"

import { useExercise } from "../../hooks/useTraining"
import { useLiveSessionStore } from "../../store/liveSession.store"
import type { LiveExercise } from "../../store/liveSessionLogic"
import { formatDuration } from "../../utils/format"
import { RetryState, SingleChips } from "../Controls/Controls"
import ExerciseMediaPlayer from "../ExerciseMediaPlayer/ExerciseMediaPlayer"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./LiveSession.module.css"

const REST_CHOICES = [0, 30, 45, 60, 90, 120, 180] as const
const NOTES_MAX = 200

export function HowToSheet({ exerciseId, name, onClose }: { exerciseId: string; name: string; onClose: () => void }) {
    const query = useExercise(exerciseId)
    const exercise = query.data
    return (
        <TrainingSheet title={name} onClose={onClose} size="full">
            {(_close, navigateAway) => (
                <div className={styles.sheetBody}>
                    {query.isPending ? (
                        <div className={styles.skeleton} aria-busy="true" />
                    ) : query.isError || !exercise ? (
                        <RetryState message="Couldn't load how to do it." onRetry={() => void query.refetch()} />
                    ) : (
                        <>
                            {!exercise.locked && (
                                <ExerciseMediaPlayer media={exercise.media} name={exercise.name} fallbackThumb={exercise.thumb_url} />
                            )}
                            {exercise.summary && <p className={styles.howSummary}>{exercise.summary}</p>}
                            {exercise.steps.length > 0 && (
                                <section>
                                    <h3 className={styles.howTitle}>How to</h3>
                                    <ol className={styles.howList}>
                                        {exercise.steps.map((step, i) => (
                                            <li key={i}>{step}</li>
                                        ))}
                                    </ol>
                                </section>
                            )}
                            {exercise.cues.length > 0 && (
                                <section>
                                    <h3 className={styles.howTitle}>Coach tips</h3>
                                    <ul className={styles.howList}>
                                        {exercise.cues.map((cue, i) => (
                                            <li key={i}>{cue}</li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                            {exercise.mistakes.length > 0 && (
                                <section>
                                    <h3 className={styles.howTitle}>Common mistakes</h3>
                                    <ul className={styles.howList}>
                                        {exercise.mistakes.map((mistake, i) => (
                                            <li key={i}>{mistake}</li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                            <button
                                type="button"
                                className={styles.linkBtn}
                                onClick={() => navigateAway(`/training/exercises/${exercise.id}`)}
                            >
                                Open the exercise page
                                <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
                            </button>
                        </>
                    )}
                </div>
            )}
        </TrainingSheet>
    )
}

export function ExerciseOptionsSheet({
    exercise,
    onClose,
    onRemove,
}: {
    exercise: LiveExercise
    onClose: () => void
    onRemove: () => void
}) {
    const updateExercise = useLiveSessionStore((s) => s.updateExercise)
    const [notes, setNotes] = useState(exercise.notes)
    const rests = [...new Set<number>([...REST_CHOICES, exercise.restSeconds])].sort((a, b) => a - b)

    return (
        <TrainingSheet
            title={exercise.name}
            onClose={() => {
                updateExercise(exercise.key, { notes: notes.slice(0, NOTES_MAX) })
                void settleViewport()
                onClose()
            }}
        >
            {(close) => (
                <div className={styles.sheetBody}>
                    <label className={styles.sheetField} htmlFor="live-ex-notes">
                        <span className={styles.sheetLabel}>Notes</span>
                        <textarea
                            id="live-ex-notes"
                            className={styles.sheetTextarea}
                            value={notes}
                            maxLength={NOTES_MAX}
                            rows={3}
                            placeholder="Anything to remember about this one"
                            onChange={(event) => setNotes(event.target.value)}
                        />
                        <span className={styles.counter}>
                            {notes.length}/{NOTES_MAX}
                        </span>
                    </label>
                    <div className={styles.sheetField}>
                        <span className={styles.sheetLabel}>Rest timer</span>
                        <SingleChips
                            label="Rest after each set"
                            value={String(exercise.restSeconds)}
                            options={rests.map((seconds) => ({
                                value: String(seconds),
                                label: seconds === 0 ? "None" : formatDuration(seconds),
                            }))}
                            onChange={(value) => updateExercise(exercise.key, { restSeconds: Number(value ?? 0) })}
                        />
                    </div>
                    <div className={styles.sheetActions}>
                        <Button fullWidth onClick={close}>
                            Done
                        </Button>
                        <Button
                            variant="outline"
                            fullWidth
                            leftIcon={<Icon icon="mdi:delete-outline" width={18} height={18} />}
                            onClick={() => {
                                close()
                                onRemove()
                            }}
                        >
                            Remove exercise
                        </Button>
                    </div>
                </div>
            )}
        </TrainingSheet>
    )
}

export function RenameSheet({ name, onClose }: { name: string; onClose: () => void }) {
    const rename = useLiveSessionStore((s) => s.rename)
    const [value, setValue] = useState(name)
    return (
        <TrainingSheet title="Rename session" onClose={onClose}>
            {(close) => (
                <form
                    className={styles.sheetBody}
                    onSubmit={(event) => {
                        event.preventDefault()
                        rename(value)
                        void settleViewport()
                        close()
                    }}
                >
                    <label className={styles.sheetField} htmlFor="live-rename">
                        <span className={styles.sheetLabel}>Name</span>
                        <input
                            id="live-rename"
                            className={styles.sheetInput}
                            value={value}
                            maxLength={80}
                            onChange={(event) => setValue(event.target.value)}
                        />
                    </label>
                    <Button type="submit" fullWidth disabled={value.trim().length === 0}>
                        Save
                    </Button>
                </form>
            )}
        </TrainingSheet>
    )
}
