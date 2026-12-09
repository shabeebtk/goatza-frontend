/**
 * Training query keys, in a file of their own so the match diary's hooks can
 * import them without importing the training hooks (and the training hooks
 * import the diary's keys: one file each way would be a cycle).
 *
 * Everything is self-scoped (the API takes no id for the owner), so keys carry
 * filters, never a user id. Signing out clears the whole cache.
 */

import type { ExerciseFilters, ProgressDays, ProgressWeeks } from "../types"

export const trainingKeys = {
    all: ["training"] as const,
    catalog: () => ["training", "catalog"] as const,
    home: () => ["training", "home"] as const,
    settings: () => ["training", "settings"] as const,
    exercises: () => ["training", "exercises"] as const,
    exerciseList: (filters: ExerciseFilters) => ["training", "exercises", "list", filters] as const,
    exercise: (id: string) => ["training", "exercise", id] as const,
    exerciseHistories: () => ["training", "exercise-history"] as const,
    exerciseHistory: (id: string) => ["training", "exercise-history", id] as const,
    routines: () => ["training", "routines"] as const,
    routineList: (scope: string, sportId?: string | null) =>
        ["training", "routines", scope, sportId ?? ""] as const,
    routine: (id: string) => ["training", "routine", id] as const,
    prefills: () => ["training", "prefill"] as const,
    prefill: (ids: string[]) => ["training", "prefill", [...ids].sort().join(",")] as const,
    sessions: () => ["training", "sessions"] as const,
    session: (id: string) => ["training", "session", id] as const,
    calendars: () => ["training", "calendar"] as const,
    calendar: (month: string) => ["training", "calendar", month] as const,
    bests: () => ["training", "bests"] as const,
    summaries: () => ["training", "summary"] as const,
    summary: (username: string) => ["training", "summary", username] as const,
    /** Every programs list (the prefix): invalidate this one. */
    programLists: () => ["training", "programs"] as const,
    programs: (sportId?: string | null) => ["training", "programs", sportId ?? ""] as const,
    program: (id: string) => ["training", "program", id] as const,
    /** Both progress reads (the prefix): every session write moves them. */
    progress: () => ["training", "progress"] as const,
    exerciseProgress: (id: string, metric: string | null, bucket: number | null, days: ProgressDays) =>
        ["training", "progress", "exercise", id, metric ?? "", bucket ?? "", days] as const,
    weeklyProgress: (weeks: ProgressWeeks) => ["training", "progress", "weeks", weeks] as const,
}

export const streakKeys = {
    me: () => ["streaks", "me"] as const,
}
