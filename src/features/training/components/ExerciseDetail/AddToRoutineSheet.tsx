"use client"

import { useState } from "react"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"

import { trainingKeys, useRoutines, useUpdateRoutine } from "../../hooks/useTraining"
import { fetchRoutineApi } from "../../services/training.api"
import { getTrainingErrorMessage } from "../../trainingErrors"
import type { ExerciseItem } from "../../types"
import { countOf } from "../../utils/format"
import { entryToPayload, exerciseToPayload, ROUTINE_ITEMS_MAX } from "../../utils/routineItems"
import { RetryState } from "../Controls/Controls"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./ExerciseDetail.module.css"

/**
 * The player's routines; picking one adds this exercise at the end with its
 * defaults. The routine is read fresh first, because a routine is written
 * whole and a stale list would drop someone's last edit.
 */
export default function AddToRoutineSheet({
    exercise,
    onClose,
}: {
    exercise: Pick<ExerciseItem, "id" | "name" | "defaults">
    onClose: () => void
}) {
    const qc = useQueryClient()
    const { show } = useToast()
    const routines = useRoutines("mine")
    const update = useUpdateRoutine()
    const [busyId, setBusyId] = useState<string | null>(null)

    const add = async (routineId: string, name: string, close: () => void) => {
        if (busyId) return
        setBusyId(routineId)
        try {
            const routine = await qc.fetchQuery({
                queryKey: trainingKeys.routine(routineId),
                queryFn: () => fetchRoutineApi(routineId),
                staleTime: 0,
            })
            if (routine.items.length >= ROUTINE_ITEMS_MAX) {
                show({ title: `This routine is full (${ROUTINE_ITEMS_MAX} exercises).`, variant: "error" })
                return
            }
            await update.mutateAsync({
                id: routineId,
                body: { items: [...routine.items.map(entryToPayload), exerciseToPayload(exercise)] },
            })
            show({ title: `Added to ${name}`, variant: "success" })
            close()
        } catch (error) {
            show({ title: getTrainingErrorMessage(error, "Couldn't add it. Try again."), variant: "error" })
        } finally {
            setBusyId(null)
        }
    }

    return (
        <TrainingSheet title="Add to routine" onClose={onClose} intercept={() => busyId !== null}>
            {(close, navigateAway) => (
                <div className={styles.routineSheet}>
                    <button
                        type="button"
                        className={styles.routineOption}
                        onClick={() => navigateAway(`/training/routines/new?exercise=${exercise.id}`)}
                    >
                        <span className={styles.routineIcon} data-tone="brand" aria-hidden="true">
                            <Icon icon="mdi:plus" width={22} height={22} />
                        </span>
                        <span className={styles.routineText}>
                            <span className={styles.routineName}>New routine with this exercise</span>
                        </span>
                    </button>

                    {routines.isPending ? (
                        [0, 1].map((i) => <div key={i} className={styles.skeleton} data-size="row" />)
                    ) : routines.isError ? (
                        <RetryState message="Couldn't load your routines." onRetry={() => void routines.refetch()} />
                    ) : (
                        routines.data.map((routine) => {
                            const full = routine.exercises_count >= ROUTINE_ITEMS_MAX
                            return (
                                <button
                                    key={routine.id}
                                    type="button"
                                    className={styles.routineOption}
                                    disabled={busyId !== null}
                                    aria-busy={busyId === routine.id}
                                    onClick={() => void add(routine.id, routine.name, close)}
                                >
                                    <span className={styles.routineIcon} aria-hidden="true">
                                        <Icon icon="mdi:format-list-bulleted" width={20} height={20} />
                                    </span>
                                    <span className={styles.routineText}>
                                        <span className={styles.routineName}>{routine.name}</span>
                                        <span className={styles.muted}>
                                            {full ? "Full" : countOf(routine.exercises_count, "exercise")}
                                        </span>
                                    </span>
                                    {busyId === routine.id && (
                                        <Icon icon="mdi:loading" className={styles.spin} width={20} height={20} aria-hidden="true" />
                                    )}
                                </button>
                            )
                        })
                    )}
                </div>
            )}
        </TrainingSheet>
    )
}
