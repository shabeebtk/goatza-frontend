"use client"

/**
 * React Query bindings for training.
 *
 * Keys live in ./trainingKeys (re-exported here). Every call is made as the
 * person (see training.api.ts).
 *
 * THE CACHE RULE THAT MATTERS: a saved session moves the home (recent, week
 * card), the sessions list, the calendar, the bests, every exercise's history,
 * detail ("Your bests", "Last time") and prefill, the streak, AND the match
 * diary's season card and settings row, because there is ONE activity streak
 * fed by matches and training, and the badges. `invalidateAfterSessionWrite`
 * is that list; the outbox calls it too. Leaving one out does not throw: it
 * leaves a screen that disagrees with another, which nobody reports.
 *
 * A program write (start, skip, leave) moves the programs lists, that
 * program's page and the home (`invalidateAfterProgramWrite`); a skip that
 * finished it moves the badges too. A session save that answered a program
 * calls the same (the outbox does, from the answer's `program`).
 *
 * Error toasts for writes are left to the calling component (it knows the
 * words), except the settings switches, which roll back and toast here.
 */

import {
    keepPreviousData,
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient,
    type QueryClient,
} from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { matchDiaryKeys } from "@/features/matchDiary/hooks/useMatchDiary"
import { badgesKeys } from "@/features/badges/hooks/badgesKeys"

import {
    copyRoutineApi,
    createExerciseApi,
    createRoutineApi,
    deleteExerciseApi,
    deleteRoutineApi,
    deleteSessionApi,
    fetchExerciseApi,
    fetchExerciseHistoryApi,
    fetchExerciseProgressApi,
    fetchExercisesApi,
    fetchPrefillApi,
    fetchRoutineApi,
    fetchRoutinesApi,
    fetchSessionApi,
    fetchSessionsApi,
    fetchTrainingBestsApi,
    fetchTrainingCalendarApi,
    fetchTrainingCatalogApi,
    fetchTrainingHomeApi,
    fetchTrainingSettingsApi,
    fetchTrainingSummaryApi,
    fetchWeeklyProgressApi,
    getProgramApi,
    leaveProgramApi,
    listProgramsApi,
    skipProgramDayApi,
    startProgramApi,
    updateExerciseApi,
    updateRoutineApi,
    updateSessionApi,
    updateTrainingSettingsApi,
    type RoutineScope,
} from "../services/training.api"
import { fetchMyStreakApi } from "../services/streaks.api"
import { getTrainingErrorMessage } from "../trainingErrors"
import type {
    CustomExercisePayload,
    ExerciseFilters,
    ProgramDetail,
    ProgressDays,
    ProgressWeeks,
    RoutinePayload,
    SessionPatchPayload,
    TrainingSettings,
    TrainingSettingsPatch,
} from "../types"
import { streakKeys, trainingKeys } from "./trainingKeys"

export { streakKeys, trainingKeys }

const CATALOG_STALE_MS = 10 * 60_000
const SETTINGS_STALE_MS = 60_000
const SETTINGS_MUTATION_KEY = ["training", "settings", "update"] as const

type Enabled = { enabled?: boolean }

// ── Shared invalidations ──────────────────────────────────────

/** Everything a saved, edited or deleted session can move. */
export const invalidateAfterSessionWrite = (qc: QueryClient) => {
    qc.invalidateQueries({ queryKey: trainingKeys.home() })
    qc.invalidateQueries({ queryKey: trainingKeys.sessions() })
    qc.invalidateQueries({ queryKey: ["training", "session"] })
    qc.invalidateQueries({ queryKey: trainingKeys.bests() })
    // A drill's chart and the weekly overview (both progress reads).
    qc.invalidateQueries({ queryKey: trainingKeys.progress() })
    qc.invalidateQueries({ queryKey: trainingKeys.calendars() })
    qc.invalidateQueries({ queryKey: trainingKeys.exerciseHistories() })
    qc.invalidateQueries({ queryKey: ["training", "exercise"] })
    qc.invalidateQueries({ queryKey: trainingKeys.prefills() })
    qc.invalidateQueries({ queryKey: trainingKeys.summaries() })
    qc.invalidateQueries({ queryKey: streakKeys.me() })
    // One streak for matches and training: the diary's season card ("Active
    // N weeks running") and its settings row read the same number.
    qc.invalidateQueries({ queryKey: matchDiaryKeys.summaries() })
    qc.invalidateQueries({ queryKey: matchDiaryKeys.settings() })
    // Badges count sessions, hours, bests and sets: the /badges page and the
    // profile's badges (the prefix, like the training summaries above; the
    // owner's own read is the one that can change).
    qc.invalidateQueries({ queryKey: badgesKeys.me() })
    qc.invalidateQueries({ queryKey: badgesKeys.users() })
    // Challenges count the same things between their dates (the prefix: the
    // list and every challenge page).
    qc.invalidateQueries({ queryKey: badgesKeys.challenges() })
}

/**
 * Everything a program write can move: every programs list (the enrollment
 * tag), that program's page, the home (its card, its rail), and with
 * `badges` the player's badges ("Program finisher").
 */
export const invalidateAfterProgramWrite = (
    qc: QueryClient,
    programId: string,
    options: { badges?: boolean } = {}
) => {
    qc.invalidateQueries({ queryKey: trainingKeys.programLists() })
    qc.invalidateQueries({ queryKey: trainingKeys.program(programId) })
    qc.invalidateQueries({ queryKey: trainingKeys.home() })
    if (options.badges) qc.invalidateQueries({ queryKey: badgesKeys.me() })
}

const invalidateAfterRoutineWrite = (qc: QueryClient, id?: string) => {
    qc.invalidateQueries({ queryKey: trainingKeys.routines() })
    if (id) qc.invalidateQueries({ queryKey: trainingKeys.routine(id) })
    qc.invalidateQueries({ queryKey: trainingKeys.home() })
    // The catalog carries "{used} of {limit}" routines.
    qc.invalidateQueries({ queryKey: trainingKeys.catalog() })
}

const invalidateAfterExerciseWrite = (qc: QueryClient, id?: string) => {
    qc.invalidateQueries({ queryKey: trainingKeys.exercises() })
    if (id) qc.invalidateQueries({ queryKey: trainingKeys.exercise(id) })
    // A routine shows a removed custom exercise as "Removed".
    qc.invalidateQueries({ queryKey: trainingKeys.routines() })
    qc.invalidateQueries({ queryKey: ["training", "routine"] })
}

// ── Catalog, home, settings ───────────────────────────────────

export const useTrainingCatalog = (options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.catalog(),
        queryFn: fetchTrainingCatalogApi,
        staleTime: CATALOG_STALE_MS,
        enabled: options.enabled ?? true,
    })

export const useTrainingHome = (options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.home(),
        queryFn: fetchTrainingHomeApi,
        enabled: options.enabled ?? true,
    })

export const useTrainingSettings = (options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.settings(),
        queryFn: fetchTrainingSettingsApi,
        staleTime: SETTINGS_STALE_MS,
        enabled: options.enabled ?? true,
    })

/**
 * PATCH any subset of the settings. Optimistic: the cache moves at once, a
 * refusal puts it back and toasts. The server's answer replaces the cache.
 */
export const useUpdateTrainingSettings = (options: { silent?: boolean } = {}) => {
    const qc = useQueryClient()
    const { show } = useToast()
    return useMutation({
        mutationKey: SETTINGS_MUTATION_KEY,
        mutationFn: (patch: TrainingSettingsPatch) => updateTrainingSettingsApi(patch),
        onMutate: async (patch) => {
            await qc.cancelQueries({ queryKey: trainingKeys.settings() })
            const previous = qc.getQueryData<TrainingSettings>(trainingKeys.settings())
            if (previous) {
                qc.setQueryData<TrainingSettings>(trainingKeys.settings(), { ...previous, ...patch })
            }
            return { previous }
        },
        onError: (error, _patch, context) => {
            // Several switches can be in flight. Only the last one standing may
            // put the snapshot back; otherwise it would undo the others, so the
            // server's copy is fetched instead.
            if (qc.isMutating({ mutationKey: SETTINGS_MUTATION_KEY }) > 1) {
                qc.invalidateQueries({ queryKey: trainingKeys.settings() })
            } else if (context?.previous) {
                qc.setQueryData(trainingKeys.settings(), context.previous)
            }
            if (!options.silent) {
                show({
                    title: "Couldn't save that",
                    message: getTrainingErrorMessage(error, "Your change wasn't saved. Try again."),
                    variant: "error",
                })
            }
        },
        onSuccess: (settings) => {
            // An older answer must not overwrite a newer optimistic change.
            if (qc.isMutating({ mutationKey: SETTINGS_MUTATION_KEY }) <= 1) {
                qc.setQueryData(trainingKeys.settings(), settings)
            }
        },
        onSettled: () => {
            qc.invalidateQueries({ queryKey: trainingKeys.home() })
            qc.invalidateQueries({ queryKey: trainingKeys.catalog() })
            qc.invalidateQueries({ queryKey: streakKeys.me() })
        },
    })
}

// ── Exercises ─────────────────────────────────────────────────

export const useExercises = (filters: ExerciseFilters, options: Enabled = {}) =>
    useInfiniteQuery({
        queryKey: trainingKeys.exerciseList(filters),
        queryFn: ({ pageParam }) => fetchExercisesApi(filters, pageParam),
        initialPageParam: null as string | null,
        getNextPageParam: (last) => last.next_cursor ?? undefined,
        enabled: options.enabled ?? true,
    })

export const useExercise = (id: string | null | undefined) =>
    useQuery({
        queryKey: trainingKeys.exercise(id ?? ""),
        queryFn: () => fetchExerciseApi(id as string),
        enabled: Boolean(id),
    })

export const useExerciseHistory = (id: string, options: Enabled = {}) =>
    useInfiniteQuery({
        queryKey: trainingKeys.exerciseHistory(id),
        queryFn: ({ pageParam }) => fetchExerciseHistoryApi(id, pageParam),
        initialPageParam: null as string | null,
        getNextPageParam: (last) => last.next_cursor ?? undefined,
        enabled: (options.enabled ?? true) && Boolean(id),
    })

export const useCreateExercise = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (body: CustomExercisePayload) => createExerciseApi(body),
        onSuccess: (exercise) => {
            qc.setQueryData(trainingKeys.exercise(exercise.id), exercise)
            invalidateAfterExerciseWrite(qc, exercise.id)
        },
    })
}

export const useUpdateExercise = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: ({ id, body }: { id: string; body: Partial<CustomExercisePayload> }) =>
            updateExerciseApi(id, body),
        onSuccess: (exercise) => {
            qc.setQueryData(trainingKeys.exercise(exercise.id), exercise)
            invalidateAfterExerciseWrite(qc, exercise.id)
        },
    })
}

export const useDeleteExercise = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => deleteExerciseApi(id),
        onSuccess: (_data, id) => {
            qc.removeQueries({ queryKey: trainingKeys.exercise(id) })
            invalidateAfterExerciseWrite(qc)
        },
    })
}

export const usePrefill = (ids: string[], options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.prefill(ids),
        queryFn: () => fetchPrefillApi(ids),
        enabled: (options.enabled ?? true) && ids.length > 0,
        staleTime: 5 * 60_000,
    })

// ── Routines ──────────────────────────────────────────────────

export const useRoutines = (
    scope: RoutineScope,
    sportId?: string | null,
    options: Enabled = {}
) =>
    useQuery({
        queryKey: trainingKeys.routineList(scope, sportId),
        queryFn: () => fetchRoutinesApi(scope, sportId),
        enabled: options.enabled ?? true,
    })

export const useRoutine = (id: string | null | undefined) =>
    useQuery({
        queryKey: trainingKeys.routine(id ?? ""),
        queryFn: () => fetchRoutineApi(id as string),
        enabled: Boolean(id),
    })

export const useCreateRoutine = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (body: RoutinePayload) => createRoutineApi(body),
        onSuccess: (routine) => {
            qc.setQueryData(trainingKeys.routine(routine.id), routine)
            invalidateAfterRoutineWrite(qc, routine.id)
        },
    })
}

export const useUpdateRoutine = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: ({ id, body }: { id: string; body: Partial<RoutinePayload> }) =>
            updateRoutineApi(id, body),
        onSuccess: (routine) => {
            qc.setQueryData(trainingKeys.routine(routine.id), routine)
            invalidateAfterRoutineWrite(qc, routine.id)
        },
    })
}

export const useDeleteRoutine = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => deleteRoutineApi(id),
        onSuccess: (_data, id) => {
            qc.removeQueries({ queryKey: trainingKeys.routine(id) })
            invalidateAfterRoutineWrite(qc)
        },
    })
}

export const useCopyRoutine = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => copyRoutineApi(id),
        onSuccess: (routine) => {
            qc.setQueryData(trainingKeys.routine(routine.id), routine)
            invalidateAfterRoutineWrite(qc, routine.id)
        },
    })
}

// ── Programs ──────────────────────────────────────────────────

export const usePrograms = (sportId?: string | null, options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.programs(sportId),
        queryFn: () => listProgramsApi(sportId),
        enabled: options.enabled ?? true,
    })

export const useProgram = (id: string | null | undefined) =>
    useQuery({
        queryKey: trainingKeys.program(id ?? ""),
        queryFn: () => getProgramApi(id as string),
        enabled: Boolean(id),
    })

const storeProgram = (qc: QueryClient, program: ProgramDetail) =>
    qc.setQueryData(trainingKeys.program(program.id), program)

/** Start, or with `switch: true` switch to, a program. The answer is its page. */
export const useStartProgram = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: ({ id, switch: switchTo }: { id: string; switch?: boolean }) =>
            startProgramApi(id, { switch: switchTo }),
        onSuccess: (program, { id }) => {
            storeProgram(qc, program)
            invalidateAfterProgramWrite(qc, id)
        },
    })
}

export const useSkipProgramDay = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => skipProgramDayApi(id),
        onSuccess: (answer, id) => {
            storeProgram(qc, answer.program)
            // A skip can finish the program, which can earn Program finisher.
            invalidateAfterProgramWrite(qc, id, { badges: true })
        },
    })
}

export const useLeaveProgram = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => leaveProgramApi(id),
        onSuccess: (program, id) => {
            storeProgram(qc, program)
            invalidateAfterProgramWrite(qc, id)
        },
    })
}

// ── Sessions ──────────────────────────────────────────────────

export const useSessions = (options: Enabled = {}) =>
    useInfiniteQuery({
        queryKey: trainingKeys.sessions(),
        queryFn: ({ pageParam }) => fetchSessionsApi(pageParam),
        initialPageParam: null as string | null,
        getNextPageParam: (last) => last.next_cursor ?? undefined,
        enabled: options.enabled ?? true,
    })

export const useSession = (id: string | null | undefined) =>
    useQuery({
        queryKey: trainingKeys.session(id ?? ""),
        queryFn: () => fetchSessionApi(id as string),
        enabled: Boolean(id),
    })

export const useUpdateSession = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: ({ id, body }: { id: string; body: SessionPatchPayload }) =>
            updateSessionApi(id, body),
        onSuccess: (answer) => {
            qc.setQueryData(trainingKeys.session(answer.session.id), answer.session)
            qc.setQueryData(streakKeys.me(), answer.streak)
            invalidateAfterSessionWrite(qc)
        },
    })
}

export const useDeleteSession = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => deleteSessionApi(id),
        onSuccess: (answer, id) => {
            qc.removeQueries({ queryKey: trainingKeys.session(id) })
            qc.setQueryData(streakKeys.me(), answer.streak)
            invalidateAfterSessionWrite(qc)
        },
    })
}

export const useTrainingCalendar = (month: string, options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.calendar(month),
        queryFn: () => fetchTrainingCalendarApi(month),
        enabled: options.enabled ?? true,
    })

export const useTrainingBests = (options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.bests(),
        queryFn: fetchTrainingBestsApi,
        enabled: options.enabled ?? true,
    })

/**
 * One drill's progress chart. A new metric, bucket or range keeps the last
 * answer on screen until the next one lands (no flash to a skeleton), but
 * never another drill's: `isPlaceholderData` says the frame is stale.
 */
export const useExerciseProgress = (
    exerciseId: string,
    choice: { metric: string | null; bucket: number | null; days: ProgressDays },
    options: Enabled = {}
) =>
    useQuery({
        queryKey: trainingKeys.exerciseProgress(exerciseId, choice.metric, choice.bucket, choice.days),
        queryFn: () => fetchExerciseProgressApi(exerciseId, choice),
        enabled: (options.enabled ?? true) && Boolean(exerciseId),
        placeholderData: (previous, previousQuery) =>
            previousQuery?.queryKey[3] === exerciseId ? previous : undefined,
    })

/** The weekly overview; a new range keeps the last one on screen meanwhile. */
export const useWeeklyProgress = (weeks: ProgressWeeks, options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.weeklyProgress(weeks),
        queryFn: () => fetchWeeklyProgressApi(weeks),
        enabled: options.enabled ?? true,
        placeholderData: keepPreviousData,
    })

/** Somebody's profile line; null is the server's one 404 (hidden or none). */
export const useTrainingSummary = (username: string | null | undefined, options: Enabled = {}) =>
    useQuery({
        queryKey: trainingKeys.summary(username ?? ""),
        queryFn: () => fetchTrainingSummaryApi(username as string),
        enabled: (options.enabled ?? true) && Boolean(username),
        staleTime: 60_000,
    })

export const useMyStreak = (options: Enabled = {}) =>
    useQuery({
        queryKey: streakKeys.me(),
        queryFn: fetchMyStreakApi,
        enabled: options.enabled ?? true,
    })
