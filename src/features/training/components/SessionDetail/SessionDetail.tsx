"use client"

/**
 * /training/history/[sessionId]: one session, read. The header (name, day,
 * start time on the session's own clock, duration, how it felt, "Logged" for a
 * session entered afterwards), the numbers, notes, then every exercise with its
 * sets; a set that set a best says "New best" (icon + word, never colour alone).
 *
 * Share opens the card sheet, Edit goes to the focused editor, and ⋯ Delete
 * asks first: bests and the streak are worked out again on the server.
 *
 * A session older than the free history answers `{locked: true}`: a calm card
 * with the way to Pro. Anything the server won't serve is one sentence.
 */

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { BackHeader, Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { isUnavailableError } from "@/shared/components/UnavailableState/UnavailableState"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useDeleteSession, useSession, useTrainingCatalog } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import { isLockedSession, type SessionDetail as Detail, type Units } from "../../types"
import {
    formatDuration,
    formatHighlight,
    formatSetValues,
    formatTimeIn,
    formatWeekdayDay,
    plural,
} from "../../utils/format"
import { circuitBlocks } from "../../utils/routineItems"
import { getTrainingErrorMessage } from "../../trainingErrors"
import { RetryState } from "../Controls/Controls"
import { FEELS } from "../LiveSession/FinishStep"
import ShareSessionButton from "../TrainingShareSheet/ShareSessionButton"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./SessionDetail.module.css"

export default function SessionDetail({ sessionId }: { sessionId: string }) {
    const session = useSession(sessionId)
    const { units, today } = useTrainingUnits()
    const { data: catalog } = useTrainingCatalog()
    const upgrade = useTrainingUpgrade()

    if (session.isPending) {
        return (
            <div className={styles.page}>
                <BackHeader title="Session" fallback="/training/history" />
                <div className={styles.body} aria-busy="true">
                    <div className={styles.skeleton} data-size="title" />
                    <div className={styles.skeleton} data-size="stats" />
                    <div className={styles.skeleton} data-size="block" />
                </div>
            </div>
        )
    }

    if (session.isError && !session.data) {
        return (
            <div className={styles.page}>
                <BackHeader title="Session" fallback="/training/history" />
                <div className={styles.body}>
                    {isUnavailableError(session.error) ? (
                        <div className={styles.notice}>
                            <Icon icon="mdi:file-hidden" width={32} height={32} aria-hidden="true" />
                            <p>This session isn&apos;t available.</p>
                            <Button as="a" href="/training/history" variant="outline">
                                Back to history
                            </Button>
                        </div>
                    ) : (
                        <RetryState message="Couldn't load this session." onRetry={() => void session.refetch()} />
                    )}
                </div>
            </div>
        )
    }

    const data = session.data
    if (isLockedSession(data)) {
        const days = catalog?.limits.history_days
        return (
            <div className={styles.page}>
                <BackHeader title={data.name || "Session"} fallback="/training/history" />
                <div className={styles.body}>
                    <div className={styles.locked}>
                        <Icon icon="mdi:lock-outline" width={32} height={32} aria-hidden="true" />
                        <p className={styles.lockedTitle}>{data.name}</p>
                        <p className={styles.muted}>{formatWeekdayDay(data.local_date, today)}</p>
                        <p>
                            {days
                                ? `This session is older than ${days} days. See it again with Pro.`
                                : "See this session again with Pro."}
                        </p>
                        <Button onClick={() => upgrade("history")}>See your full history</Button>
                    </div>
                </div>
            </div>
        )
    }

    return <SessionRead session={data} units={units} today={today} />
}

function SessionRead({ session, units, today }: { session: Detail; units: Units; today: string }) {
    const router = useRouter()
    const { show } = useToast()
    const remove = useDeleteSession()
    const [menu, setMenu] = useState(false)
    const [asking, setAsking] = useState(false)

    const feel = FEELS.find((row) => row.value === session.feel)
    const highlight = formatHighlight(session.stats.highlight, units)
    const start = formatTimeIn(session.started_at, session.timezone)
    const meta = [formatWeekdayDay(session.local_date, today), start, formatDuration(session.duration_seconds)].filter(Boolean)
    const sets = session.exercises.reduce((total, exercise) => total + exercise.sets.length, 0)

    const confirmDelete = () => {
        setAsking(false)
        remove.mutate(session.id, {
            onSuccess: () => {
                show({ title: "Session deleted", variant: "success" })
                router.replace("/training/history")
            },
            onError: (error) => show({ title: getTrainingErrorMessage(error, "Couldn't delete this session."), variant: "error" }),
        })
    }

    return (
        <div className={styles.page}>
            <BackHeader title="Session" fallback="/training/history" />
            <div className={styles.body}>
                <header className={styles.header}>
                    <div className={styles.titleRow}>
                        <h1 className={styles.name}>{session.name}</h1>
                        <button
                            type="button"
                            className={styles.moreBtn}
                            aria-label="More options"
                            onClick={() => setMenu(true)}
                        >
                            <Icon icon="mdi:dots-horizontal" width={24} height={24} />
                        </button>
                    </div>
                    <p className={styles.meta}>{meta.join(" · ")}</p>
                    <div className={styles.tags}>
                        {feel && (
                            <span className={styles.tag}>
                                <Icon icon={feel.icon} width={16} height={16} aria-hidden="true" />
                                Felt {feel.label.toLowerCase()}
                            </span>
                        )}
                        {session.source === "logged" && (
                            <span className={styles.tag}>
                                <Icon icon="mdi:notebook-edit-outline" width={16} height={16} aria-hidden="true" />
                                Logged
                            </span>
                        )}
                    </div>
                </header>

                <dl className={styles.stats}>
                    <div>
                        <dt>{plural(session.exercises.length, "Exercise")}</dt>
                        <dd>{session.exercises.length}</dd>
                    </div>
                    <div>
                        <dt>{plural(sets, "Set")}</dt>
                        <dd>{sets}</dd>
                    </div>
                    {session.pb_count > 0 && (
                        <div>
                            <dt>New {plural(session.pb_count, "best")}</dt>
                            <dd>{session.pb_count}</dd>
                        </div>
                    )}
                    {highlight && (
                        <div data-wide="">
                            <dt>Highlight</dt>
                            <dd>{highlight}</dd>
                        </div>
                    )}
                </dl>

                {session.notes && (
                    <section className={styles.notes} aria-label="Notes">
                        <p>{session.notes}</p>
                    </section>
                )}

                <div className={styles.actions}>
                    <ShareSessionButton sessionId={session.id} localDate={session.local_date} />
                    <Button
                        as="a"
                        href={`/training/history/${session.id}/edit`}
                        variant="outline"
                        fullWidth
                        leftIcon={<Icon icon="mdi:pencil-outline" width={20} height={20} />}
                    >
                        Edit
                    </Button>
                </div>

                <section className={styles.exercises} aria-labelledby="session-exercises">
                    <h2 id="session-exercises" className={styles.sectionTitle}>
                        Exercises
                    </h2>
                    {circuitBlocks(session.exercises).map((block, index) => {
                        const cards = block.items.map((exercise) => (
                            <article key={exercise.id} className={styles.exercise}>
                                <div className={styles.exerciseHead}>
                                    <h3 className={styles.exerciseName}>{exercise.name}</h3>
                                    {!exercise.exercise.available && <span className={styles.removed}>Removed</span>}
                                </div>
                                {exercise.notes && <p className={styles.exerciseNotes}>{exercise.notes}</p>}
                                <ol className={styles.sets}>
                                    {exercise.sets.map((set, setIndex) => (
                                        <li key={set.id || setIndex} className={styles.set}>
                                            <span className={styles.setNo}>{setIndex + 1}</span>
                                            <span className={styles.setValue}>
                                                {formatSetValues(exercise.measure, set, units)}
                                                {set.side ? ` · ${set.side === "left" ? "Left" : "Right"}` : ""}
                                            </span>
                                            {set.pb_metrics.length > 0 && (
                                                <span className={styles.newBest}>
                                                    <Icon icon="mdi:trophy" width={14} height={14} aria-hidden="true" />
                                                    New best
                                                </span>
                                            )}
                                        </li>
                                    ))}
                                </ol>
                            </article>
                        ))
                        if (block.group == null) return cards
                        return (
                            <div key={`circuit-${index}`} className={styles.circuit}>
                                <p className={styles.circuitLabel}>
                                    <Icon icon="mdi:sync" width={16} height={16} aria-hidden="true" />
                                    Circuit
                                </p>
                                {cards}
                            </div>
                        )
                    })}
                </section>
            </div>

            <OverlayPresence>
                {menu && (
                    <TrainingSheet title="Session" onClose={() => setMenu(false)}>
                        {(close) => (
                            <div className={styles.menu}>
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    data-tone="danger"
                                    disabled={remove.isPending}
                                    onClick={() => {
                                        close()
                                        whenHistorySettled(() => setAsking(true))
                                    }}
                                >
                                    <Icon icon="mdi:delete-outline" width={20} height={20} aria-hidden="true" />
                                    Delete session
                                </button>
                            </div>
                        )}
                    </TrainingSheet>
                )}
            </OverlayPresence>

            <ConfirmDialog
                open={asking}
                title="Delete this session?"
                message="Your bests and streak will be worked out again."
                confirmLabel="Delete"
                cancelLabel="Keep it"
                tone="danger"
                onConfirm={confirmDelete}
                onCancel={() => setAsking(false)}
            />
        </div>
    )
}
