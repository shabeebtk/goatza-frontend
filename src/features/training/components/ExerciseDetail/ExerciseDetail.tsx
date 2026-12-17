"use client"

/**
 * /training/exercises/[id]: one exercise. Its media, what it trains, how to do
 * it, the player's own bests and last time, and "Add to routine". A Pro drill
 * the player can't open shows what it is with the lock, never the steps. The
 * player's own custom exercise has ⋯ Edit / Delete.
 */

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { BackHeader, Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useDeleteExercise, useExercise, useTrainingCatalog } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useStartSession } from "../../hooks/useStartSession"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import { getTrainingErrorMessage, isTrainingNotFound } from "../../trainingErrors"
import {
    DEFAULT_CATEGORY_ICON,
    equipmentLabel,
    levelLabel,
    MEASURE_EXAMPLES,
    measureLabel,
    spaceLabel,
} from "../../utils/catalogLabels"
import { formatPB, formatRelativeDay, formatSetValues, formatTarget } from "../../utils/format"
import { RetryState } from "../Controls/Controls"
import CustomExerciseSheet from "../CustomExerciseSheet/CustomExerciseSheet"
import ExerciseMediaPlayer from "../ExerciseMediaPlayer/ExerciseMediaPlayer"
import ExerciseProgress from "../ExerciseProgress/ExerciseProgress"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import AddToRoutineSheet from "./AddToRoutineSheet"
import ExerciseHistorySheet from "./ExerciseHistorySheet"
import styles from "./ExerciseDetail.module.css"

type Overlay = "history" | "routine" | "menu" | "edit" | null

export default function ExerciseDetail({ exerciseId }: { exerciseId: string }) {
    const router = useRouter()
    const { show } = useToast()
    const query = useExercise(exerciseId)
    const { data: catalog } = useTrainingCatalog()
    const { units, today } = useTrainingUnits()
    const openUpgrade = useTrainingUpgrade()
    const remove = useDeleteExercise()
    const start = useStartSession()
    const [overlay, setOverlay] = useState<Overlay>(null)
    const [confirmDelete, setConfirmDelete] = useState(false)

    const exercise = query.data

    if (query.isPending) {
        return (
            <div className={styles.page}>
                <BackHeader title="Exercise" fallback="/training/library" />
                <div className={styles.body} aria-busy="true">
                    <div className={styles.skeleton} data-size="media" />
                    <div className={styles.skeleton} data-size="line" />
                    <div className={styles.skeleton} data-size="block" />
                </div>
            </div>
        )
    }

    if (query.isError || !exercise) {
        const missing = isTrainingNotFound(query.error)
        return (
            <div className={styles.page}>
                <BackHeader title="Exercise" fallback="/training/library" />
                <div className={styles.body}>
                    {missing ? (
                        <div className={styles.empty}>
                            <Icon icon="mdi:dumbbell" width={32} height={32} aria-hidden="true" />
                            <p>This exercise isn&apos;t available.</p>
                            <Button as="a" href="/training/library" variant="outline" size="sm">
                                Browse the library
                            </Button>
                        </div>
                    ) : (
                        <RetryState
                            message={getTrainingErrorMessage(query.error, "Couldn't load this exercise.")}
                            onRetry={() => void query.refetch()}
                        />
                    )}
                </div>
            </div>
        )
    }

    const tags = [
        exercise.category.name,
        exercise.level ? levelLabel(catalog, exercise.level) : null,
        ...exercise.spaces.map((key) => spaceLabel(catalog, key)),
        ...exercise.equipment.map((key) => equipmentLabel(catalog, key)),
        exercise.needs_partner ? "Partner" : null,
    ].filter((tag): tag is string => Boolean(tag))

    const example = MEASURE_EXAMPLES[exercise.measure]
    const youLog =
        measureLabel(catalog, exercise.measure) +
        (exercise.per_side ? ", each side" : "") +
        (example ? ` (e.g. ${example})` : "")

    const doDelete = () => {
        remove.mutate(exercise.id, {
            onSuccess: () => {
                setConfirmDelete(false)
                show({ title: "Exercise deleted", variant: "success" })
                router.replace("/training/library")
            },
            onError: (error) => {
                setConfirmDelete(false)
                show({ title: getTrainingErrorMessage(error, "Couldn't delete it. Try again."), variant: "error" })
            },
        })
    }

    return (
        <div className={styles.page}>
            <BackHeader title={exercise.name} fallback="/training/library" />

            <div className={styles.body}>
                {exercise.locked ? (
                    <div className={styles.locked}>
                        <div className={styles.lockedThumb} aria-hidden="true">
                            {exercise.thumb_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={exercise.thumb_url} alt="" decoding="async" />
                            ) : (
                                <Icon icon={exercise.category.icon || DEFAULT_CATEGORY_ICON} width={48} height={48} />
                            )}
                            <span className={styles.lockedBadge}>
                                <Icon icon="mdi:lock" width={22} height={22} />
                            </span>
                        </div>
                        <p className={styles.lockedTitle}>
                            <ProBadge size="sm" /> Pro drill
                        </p>
                        {exercise.summary && <p className={styles.summary}>{exercise.summary}</p>}
                        <Button onClick={() => openUpgrade("library")} leftIcon={<Icon icon="mdi:lock-open-variant-outline" width={18} height={18} />}>
                            Unlock Pro drills
                        </Button>
                    </div>
                ) : (
                    <ExerciseMediaPlayer media={exercise.media} name={exercise.name} fallbackThumb={exercise.thumb_url} />
                )}

                <div className={styles.titleRow}>
                    <div className={styles.titleText}>
                        <h1 className={styles.name}>{exercise.name}</h1>
                        {exercise.is_custom && <span className={styles.customTag}>Your exercise</span>}
                    </div>
                    {exercise.is_custom && (
                        <button
                            type="button"
                            className={styles.moreBtn}
                            aria-label="Exercise options"
                            onClick={() => setOverlay("menu")}
                        >
                            <Icon icon="mdi:dots-horizontal" width={24} height={24} />
                        </button>
                    )}
                </div>

                {tags.length > 0 && (
                    <ul className={styles.tags} aria-label="Tags">
                        {tags.map((tag, i) => (
                            <li key={`${tag}-${i}`} className={styles.tag}>
                                {tag}
                            </li>
                        ))}
                    </ul>
                )}

                <p className={styles.youLog}>
                    <Icon icon="mdi:pencil-box-outline" width={18} height={18} aria-hidden="true" />
                    <span>
                        You log: <strong>{youLog}</strong>
                    </span>
                </p>

                {!exercise.locked && (
                    <>
                        {exercise.summary && <p className={styles.summary}>{exercise.summary}</p>}

                        {exercise.steps.length > 0 && (
                            <section className={styles.section} aria-labelledby="ex-steps">
                                <h2 id="ex-steps" className={styles.sectionTitle}>How to</h2>
                                <ol className={styles.steps}>
                                    {exercise.steps.map((step, i) => (
                                        <li key={i}>{step}</li>
                                    ))}
                                </ol>
                            </section>
                        )}

                        {exercise.cues.length > 0 && (
                            <section className={styles.section} aria-labelledby="ex-cues">
                                <h2 id="ex-cues" className={styles.sectionTitle}>Coach tips</h2>
                                <ul className={styles.bullets} data-tone="tip">
                                    {exercise.cues.map((cue, i) => (
                                        <li key={i}>{cue}</li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        {exercise.mistakes.length > 0 && (
                            <section className={styles.section} aria-labelledby="ex-mistakes">
                                <h2 id="ex-mistakes" className={styles.sectionTitle}>Common mistakes</h2>
                                <ul className={styles.bullets} data-tone="warn">
                                    {exercise.mistakes.map((mistake, i) => (
                                        <li key={i}>{mistake}</li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </>
                )}

                {(exercise.easier || exercise.harder) && (
                    <div className={styles.variants}>
                        {exercise.easier && (
                            <Link href={`/training/exercises/${exercise.easier.id}`} className={styles.variant}>
                                <span className={styles.variantLabel}>
                                    <Icon icon="mdi:arrow-down" width={14} height={14} aria-hidden="true" /> Easier
                                </span>
                                <span className={styles.variantName}>{exercise.easier.name}</span>
                            </Link>
                        )}
                        {exercise.harder && (
                            <Link href={`/training/exercises/${exercise.harder.id}`} className={styles.variant}>
                                <span className={styles.variantLabel}>
                                    <Icon icon="mdi:arrow-up" width={14} height={14} aria-hidden="true" /> Harder
                                </span>
                                <span className={styles.variantName}>{exercise.harder.name}</span>
                            </Link>
                        )}
                    </div>
                )}

                {!exercise.locked && (
                    <section className={styles.section} aria-labelledby="ex-bests">
                        <h2 id="ex-bests" className={styles.sectionTitle}>Your bests</h2>
                        {exercise.pbs.length > 0 ? (
                            <ul className={styles.bests}>
                                {exercise.pbs.map((pb) => (
                                    <li key={`${pb.metric}-${pb.bucket ?? ""}-${pb.side}`} className={styles.best}>
                                        <Icon icon="mdi:trophy-outline" width={18} height={18} aria-hidden="true" />
                                        <span>
                                            {formatPB(pb, units)}
                                            {pb.side ? ` · ${pb.side === "left" ? "Left" : "Right"}` : ""}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className={styles.muted}>Log it once and your bests show up here.</p>
                        )}
                    </section>
                )}

                {!exercise.locked && <ExerciseProgress exercise={exercise} logged={Boolean(exercise.last)} />}

                {!exercise.locked && (
                    <section className={styles.section} aria-labelledby="ex-last">
                        <div className={styles.sectionHead}>
                            <h2 id="ex-last" className={styles.sectionTitle}>Last time</h2>
                            {exercise.last && (
                                <button type="button" className={styles.linkBtn} onClick={() => setOverlay("history")}>
                                    See history
                                </button>
                            )}
                        </div>
                        {exercise.last ? (
                            <>
                                <p className={styles.muted}>{formatRelativeDay(exercise.last.local_date, today)}</p>
                                <ul className={styles.setList}>
                                    {exercise.last.sets.map((set) => (
                                        <li key={`${set.order}-${set.side}`} className={styles.setChip}>
                                            {formatSetValues(exercise.measure, set, units)}
                                            {set.side ? ` · ${set.side === "left" ? "L" : "R"}` : ""}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : (
                            <p className={styles.muted}>
                                Not logged yet. Suggested: {formatTarget(exercise.measure, exercise.defaults, units)}.
                            </p>
                        )}
                    </section>
                )}
            </div>

            {!exercise.locked && (
                <div className={styles.actionBar}>
                    <Button
                        variant="outline"
                        fullWidth
                        leftIcon={<Icon icon="mdi:playlist-plus" width={20} height={20} />}
                        onClick={() => setOverlay("routine")}
                    >
                        Add to routine
                    </Button>
                    <Button
                        fullWidth
                        leftIcon={<Icon icon="mdi:play" width={20} height={20} />}
                        onClick={() => start.startWithExercises([exercise])}
                    >
                        Start now
                    </Button>
                </div>
            )}

            <OverlayPresence>
                {overlay === "history" && (
                    <ExerciseHistorySheet
                        exerciseId={exercise.id}
                        measure={exercise.measure}
                        units={units}
                        today={today}
                        onClose={() => setOverlay(null)}
                    />
                )}
            </OverlayPresence>
            <OverlayPresence>
                {overlay === "routine" && <AddToRoutineSheet exercise={exercise} onClose={() => setOverlay(null)} />}
            </OverlayPresence>
            <OverlayPresence>
                {overlay === "menu" && (
                    <TrainingSheet title={exercise.name} onClose={() => setOverlay(null)}>
                        {(close) => (
                            <div className={styles.menu}>
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => {
                                        close()
                                        // Opens once the menu's history entry is gone, so
                                        // no dead entry is left under the edit sheet.
                                        whenHistorySettled(() => setOverlay("edit"))
                                    }}
                                >
                                    <Icon icon="mdi:pencil-outline" width={20} height={20} aria-hidden="true" />
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    data-tone="danger"
                                    onClick={() => {
                                        close()
                                        whenHistorySettled(() => setConfirmDelete(true))
                                    }}
                                >
                                    <Icon icon="mdi:delete-outline" width={20} height={20} aria-hidden="true" />
                                    Delete
                                </button>
                            </div>
                        )}
                    </TrainingSheet>
                )}
            </OverlayPresence>
            <OverlayPresence>
                {overlay === "edit" && (
                    <CustomExerciseSheet exercise={exercise} units={units} onClose={() => setOverlay(null)} />
                )}
            </OverlayPresence>

            {start.dialog}

            <ConfirmDialog
                open={confirmDelete}
                title="Delete this exercise?"
                message="Routines that use it will show it as removed. Your logged sessions keep it."
                confirmLabel={remove.isPending ? "Deleting…" : "Delete"}
                cancelLabel="Cancel"
                tone="danger"
                onConfirm={doDelete}
                onCancel={() => {
                    if (!remove.isPending) setConfirmDelete(false)
                }}
            />
        </div>
    )
}
