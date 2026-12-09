"use client"

/**
 * Every way into a live session goes through here: the home's "Start empty
 * session", a routine's "Start", an exercise's "Start now", a program day's
 * "Start Day 2" (the program page's footer and the home's "Your program"
 * card). Starting while this user already has a session asks first: [Resume
 * it] or [Discard and start new]. Render `dialog` once in the screen that uses it.
 *
 * A program day fetches its routine first (fresh, staleTime 0): a routine
 * that is gone, or marked unavailable on the day, says so and starts nothing.
 */

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"

import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"

import { fetchRoutineApi } from "../services/training.api"
import { unlockSounds } from "../sounds"
import { getMyLiveSession, useLiveSessionStore } from "../store/liveSession.store"
import { exercisesFromRoutine } from "../store/liveSessionLogic"
import { getTrainingErrorMessage, isTrainingNotFound } from "../trainingErrors"
import type { ExerciseItem, RoutineDetail } from "../types"
import { plural } from "../utils/format"
import type { ProgramDayStart } from "../utils/programs"
import { trainingKeys } from "./trainingKeys"
import { useTrainingUnits } from "./useTrainingUnits"

export const PROGRAM_DAY_UNAVAILABLE_MESSAGE =
    "This day's routine isn't available. Skip the day or pick another session."

/** A program day to start: the day, its routine's id, and whether the server said it's there. */
export type ProgramDayToStart = ProgramDayStart & { routineId: string; available?: boolean }

type Start =
    | { kind: "empty" }
    | { kind: "routine"; detail: RoutineDetail }
    | { kind: "exercises"; items: ExerciseItem[] }
    | { kind: "programDay"; program: { name: string }; day: ProgramDayStart; detail: RoutineDetail }

export function useStartSession(): {
    startEmpty: () => void
    startFromRoutine: (detail: RoutineDetail) => void
    startWithExercises: (items: ExerciseItem[]) => void
    /** Fetches the day's routine, then starts (or asks first). */
    startProgramDay: (program: { name: string }, day: ProgramDayToStart) => Promise<void>
    /** The day whose routine is being fetched, for the button's spinner. */
    startingDayId: string | null
    dialog: ReactNode
} {
    const router = useRouter()
    const qc = useQueryClient()
    const { show } = useToast()
    const { settings } = useTrainingUnits()
    const restDefault = settings?.rest_default_seconds ?? 60
    const [waiting, setWaiting] = useState<Start | null>(null)
    const [startingDayId, setStartingDayId] = useState<string | null>(null)

    const warnSkipped = (skipped: number) => {
        if (skipped <= 0) return
        show({
            title: `${skipped} ${plural(skipped, "exercise")} ${skipped === 1 ? "isn't" : "aren't"} available any more and ${skipped === 1 ? "was" : "were"} left out`,
            variant: "warning",
        })
    }

    const run = (start: Start) => {
        const store = useLiveSessionStore.getState()
        unlockSounds()
        if (start.kind === "empty") {
            if (!store.startEmpty()) return
        } else if (start.kind === "exercises") {
            if (!store.startWithExercises(start.items, restDefault)) return
        } else if (start.kind === "programDay") {
            const result = store.startFromProgramDay(start.program, start.day, start.detail, restDefault)
            if (!result) return
            warnSkipped(result.skipped)
        } else {
            const result = store.startFromRoutine(start.detail, restDefault)
            if (!result) return
            warnSkipped(result.skipped)
        }
        router.push("/training/live")
    }

    const ask = (start: Start) => {
        if (getMyLiveSession()) setWaiting(start)
        else run(start)
    }

    const startProgramDay = async (program: { name: string }, day: ProgramDayToStart) => {
        if (startingDayId) return
        if (day.available === false) {
            show({ title: PROGRAM_DAY_UNAVAILABLE_MESSAGE, variant: "warning" })
            return
        }
        setStartingDayId(day.id)
        try {
            const detail = await qc.fetchQuery({
                queryKey: trainingKeys.routine(day.routineId),
                queryFn: () => fetchRoutineApi(day.routineId),
                staleTime: 0,
            })
            // Every exercise gone: nothing to train, the same as a missing routine.
            if (exercisesFromRoutine(detail).exercises.length === 0) {
                show({ title: PROGRAM_DAY_UNAVAILABLE_MESSAGE, variant: "warning" })
                return
            }
            ask({ kind: "programDay", program, day: { id: day.id, week: day.week, order: day.order }, detail })
        } catch (error) {
            show({
                title: isTrainingNotFound(error)
                    ? PROGRAM_DAY_UNAVAILABLE_MESSAGE
                    : getTrainingErrorMessage(error, "Couldn't open this day's routine. Try again."),
                variant: isTrainingNotFound(error) ? "warning" : "error",
            })
        } finally {
            setStartingDayId(null)
        }
    }

    return {
        startEmpty: () => ask({ kind: "empty" }),
        startFromRoutine: (detail) => ask({ kind: "routine", detail }),
        startWithExercises: (items) => ask({ kind: "exercises", items }),
        startProgramDay,
        startingDayId,
        dialog: (
            <ConfirmDialog
                open={waiting !== null}
                title="You have a session in progress."
                message="Resume it, or discard it and start a new one. A discarded session isn't saved."
                confirmLabel="Discard and start new"
                cancelLabel="Resume it"
                tone="danger"
                onConfirm={() => {
                    const start = waiting
                    setWaiting(null)
                    if (!start) return
                    useLiveSessionStore.getState().discard()
                    run(start)
                }}
                onCancel={() => {
                    setWaiting(null)
                    router.push("/training/live")
                }}
            />
        ),
    }
}
