"use client"

/**
 * React Query bindings for the match diary.
 *
 * Everything owner-side is self-scoped — the API takes no id and no username on
 * the owner routes — so the keys carry filters, not user ids. The one exception
 * is `playerSummary(username)`, which reads somebody else's showcased summary.
 *
 * THE CACHE RULE THAT MATTERS: a played match feeds three different surfaces
 * that would otherwise disagree. The list shows the entry, the summary shows
 * the totals it moved, and the settings row shows the streak it may have
 * extended — all three are recomputed server-side on every write, so all three
 * are invalidated together. Getting this wrong does not throw; it just leaves a
 * player looking at a diary that says one thing and a streak that says another,
 * which is worse than an error because nobody reports it.
 *
 * Promotion is the case to keep in mind: a fixture becoming a played match
 * LEAVES `upcoming` and JOINS the list, in one PATCH. Neither side can be
 * skipped on the grounds that "it was only an edit".
 *
 * Error toasts use the shared useToast + getMatchDiaryErrorMessage pattern;
 * success toasts are left to the calling component, which knows the context the
 * message should read in.
 */

import {
    keepPreviousData,
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query"
import type { QueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { badgesKeys } from "@/features/badges/hooks/badgesKeys"
import { streakKeys, trainingKeys } from "@/features/training/hooks/trainingKeys"

import {
    createMatchApi,
    deleteMatchApi,
    fetchMatchApi,
    fetchMatchDiarySettingsApi,
    fetchMatchInsightsApi,
    fetchMatchStatFieldsApi,
    fetchMatchSummaryApi,
    fetchMatchesApi,
    fetchPlayerCardApi,
    fetchPlayerMatchSummaryApi,
    fetchSeasonReportApi,
    fetchUpcomingMatchesApi,
    getMatchDiaryErrorMessage,
    isNoAnswer,
    retryMatchDiaryQuery,
    updateMatchApi,
    updateMatchDiarySettingsApi,
    type CreateMatchPayload,
    type MatchDiarySettingsPatch,
    type UpdateMatchPayload,
} from "../services/matches.api"
import {
    MATCH_PAGE_SIZE,
    UPCOMING_LIMIT,
    type MatchEntry,
    type MatchDiarySettings,
    type MatchList,
    type MatchListFilters,
} from "../types"

// ── Query keys ────────────────────────────────────────────────

export const matchDiaryKeys = {
    all: ["matchDiary"] as const,
    lists: () => ["matchDiary", "list"] as const,
    list: (filters: MatchListFilters) =>
        ["matchDiary", "list", filters] as const,
    upcoming: () => ["matchDiary", "upcoming"] as const,
    summaries: () => ["matchDiary", "summary"] as const,
    summary: (filters: Omit<MatchListFilters, "status"> = {}) =>
        ["matchDiary", "summary", filters] as const,
    // Under `summaries()` on purpose: every write that moves the totals moves
    // these too, and invalidateAfterMatchWrite already clears that prefix.
    insights: (filters: Omit<MatchListFilters, "status"> = {}) =>
        ["matchDiary", "summary", "insights", filters] as const,
    /** Under `summaries()` like the insights. No year is "whatever the server picks". */
    report: (season?: number) =>
        ["matchDiary", "summary", "report", season ?? null] as const,
    // Under `lists()`, so an edit or a delete refreshes a looked-up row too.
    // It holds ONE entry, not pages: whoever writes to `lists()` checks for pages.
    entryLookup: (matchId: string) =>
        ["matchDiary", "list", "entry", matchId] as const,
    playerSummary: (
        username: string,
        filters: Omit<MatchListFilters, "status"> = {}
    ) => ["matchDiary", "summary", "player", username, filters] as const,
    settings: () => ["matchDiary", "settings"] as const,
    statFields: (sportId: string) =>
        ["matchDiary", "stat-fields", sportId] as const,
}

// ── Shared cache helpers ──────────────────────────────────────

/**
 * Every surface a write can move.
 *
 * `lists()` rather than one filtered key: the same match can belong to several
 * cached filter combinations (all years, this year, this sport), and there is
 * no way to know from here which of them the entry now qualifies for — a PATCH
 * that changed the date has moved it between years.
 */
export const invalidateAfterMatchWrite = (qc: QueryClient) => {
    qc.invalidateQueries({ queryKey: matchDiaryKeys.lists() })
    qc.invalidateQueries({ queryKey: matchDiaryKeys.upcoming() })
    qc.invalidateQueries({ queryKey: matchDiaryKeys.summaries() })
    // The streak lives on the settings row and is recomputed on every write.
    qc.invalidateQueries({ queryKey: matchDiaryKeys.settings() })
    // ONE activity streak is fed by matches AND training: a logged match makes
    // a week count. So the training home's week card, its calendar's soccer
    // dots and the streak itself all move with a match write.
    qc.invalidateQueries({ queryKey: trainingKeys.home() })
    qc.invalidateQueries({ queryKey: trainingKeys.calendars() })
    qc.invalidateQueries({ queryKey: streakKeys.me() })
    // And the badges that count matches, goals and clean sheets.
    qc.invalidateQueries({ queryKey: badgesKeys.me() })
    qc.invalidateQueries({ queryKey: badgesKeys.users() })
    qc.invalidateQueries({ queryKey: badgesKeys.challenges() })
}

// ── Queries ───────────────────────────────────────────────────

/**
 * The signed-in player's diary, paginated.
 *
 * Filters are SERVER params, not a client-side `.filter()`. The list is paged,
 * so filtering what has already been fetched would silently hide matches that
 * simply had not loaded yet — and the count in the response would disagree with
 * the rows on screen.
 */
export const useMatches = (
    filters: MatchListFilters = {},
    options?: { enabled?: boolean }
) =>
    useInfiniteQuery<MatchList, Error>({
        queryKey: matchDiaryKeys.list(filters),
        queryFn: ({ pageParam }) =>
            fetchMatchesApi({
                status: filters.status,
                year: filters.year,
                sport_id: filters.sportId,
                limit: MATCH_PAGE_SIZE,
                offset: pageParam as number,
            }),
        initialPageParam: 0,
        getNextPageParam: (lastPage, allPages) => {
            const fetched = allPages.reduce(
                (sum, page) => sum + page.results.length,
                0
            )
            return fetched < lastPage.count ? fetched : undefined
        },
        // Opt-out, for the callers that render on somebody ELSE's page. This
        // route is self-scoped, so leaving it on there would not leak anything
        // — it would quietly fetch the VIEWER's own diary while they look at a
        // stranger's profile, which is a request with no reader.
        enabled: options?.enabled ?? true,
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60,
        // A filter change keeps the old rows on screen until the new ones land,
        // rather than flashing skeletons for the sake of one Select.
        placeholderData: keepPreviousData,
    })

/**
 * Fixtures, next first.
 *
 * Short staleTime because `is_overdue` is computed against TODAY server-side:
 * a cached fixture that went overdue overnight would otherwise keep rendering
 * as a normal upcoming match, and the overdue strip is the single thing on this
 * page that brings a player back.
 */
export const useUpcomingMatches = (
    limit: number = UPCOMING_LIMIT,
    options?: { enabled?: boolean }
) =>
    useQuery({
        queryKey: matchDiaryKeys.upcoming(),
        queryFn: () => fetchUpcomingMatchesApi(limit),
        // Same opt-out, same reason, as `useMatches`.
        enabled: options?.enabled ?? true,
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60,
    })

export const useMatchSummary = (
    filters: Omit<MatchListFilters, "status"> = {},
    options?: { enabled?: boolean }
) =>
    useQuery({
        queryKey: matchDiaryKeys.summary(filters),
        queryFn: () =>
            fetchMatchSummaryApi({
                year: filters.year,
                sport_id: filters.sportId,
            }),
        enabled: options?.enabled ?? true,
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60,
        // Same reason as `useMatches`: it sits beside the list and changes with it.
        placeholderData: keepPreviousData,
    })

/**
 * Advanced stats for the page's own filters (Pro: person.match_stats). Locked
 * comes back as data, never as an error, so the card can show its teaser.
 */
export const useMatchInsights = (
    filters: Omit<MatchListFilters, "status"> = {},
    options?: { enabled?: boolean }
) =>
    useQuery({
        queryKey: matchDiaryKeys.insights(filters),
        queryFn: () =>
            fetchMatchInsightsApi({
                season: filters.year,
                sport_id: filters.sportId,
            }),
        enabled: options?.enabled ?? true,
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60,
        placeholderData: keepPreviousData,
    })

/** One year, ready to print. A plan refusal is an answer: it is never retried. */
export const useSeasonReport = (season?: number) =>
    useQuery({
        queryKey: matchDiaryKeys.report(season),
        queryFn: () => fetchSeasonReportApi(season),
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60,
        placeholderData: keepPreviousData,
    })

/**
 * The player card's payload, read when its share sheet opens (`enabled`). Not
 * under matchDiaryKeys: nothing else reads it, and it is only ever wanted
 * fresh, for the sheet that is opening.
 */
export const usePlayerCardData = (season: number, sportId?: string, enabled = true) =>
    useQuery({
        queryKey: ["player-card", season, sportId ?? null],
        queryFn: () => fetchPlayerCardApi(season, sportId),
        enabled,
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 30,
    })

/**
 * The query behind every match opened by id: a "Best" link, a fixture's page,
 * a reminder's `/matches?log=<id>`.
 */
export const entryLookupQuery = (matchId: string) => ({
    queryKey: matchDiaryKeys.entryLookup(matchId),
    queryFn: () => fetchMatchApi(matchId),
    staleTime: 1000 * 60,
    retry: retryMatchDiaryQuery,
})

/**
 * A match opened by id, for the detail modal.
 *
 * `find` fetches it once on the tap and says so in a toast when it can't;
 * `entry` then stays LIVE under `lists()`, so the modal reading it follows an
 * edit, and loses it (the modal closes) after a delete — the same as a row
 * from the page's own lists.
 */
export const useLookedUpMatch = () => {
    const queryClient = useQueryClient()
    const toast = useToast()
    const [target, setTarget] = useState<string | null>(null)

    const live = useQuery({
        ...entryLookupQuery(target ?? ""),
        enabled: target !== null,
    })

    const find = useCallback(
        async (matchId: string): Promise<MatchEntry | null> => {
            try {
                const found = await queryClient.fetchQuery(entryLookupQuery(matchId))
                if (found) {
                    setTarget(matchId)
                    return found
                }
                toast.show({
                    title: "That match isn't in your diary any more",
                    variant: "error",
                })
            } catch (err) {
                toast.show({
                    title: "Couldn't open that match",
                    message: getMatchDiaryErrorMessage(err),
                    variant: "error",
                })
            }
            return null
        },
        [queryClient, toast]
    )

    return { entry: target ? (live.data ?? null) : null, find }
}

/**
 * One player's showcased summary, by username.
 *
 * A 404 here is the normal answer for "this player has not switched their
 * showcase on", not a failure — and it is deliberately indistinguishable from
 * an unknown username server-side. `retryMatchDiaryQuery` stops it being
 * retried, and the caller should render nothing rather than an error.
 *
 * ALSO THE OWNER'S OWN ROUTE, and deliberately so. The endpoint short-circuits
 * the showcase flag for the owner (`get_showcase_user`), and it returns the
 * streak alongside the totals — so the profile card can be one request and one
 * code path for the owner and a visitor alike, instead of the owner needing
 * `useMatchSummary` plus `useMatchDiarySettings` and a second card to render
 * them. That also avoids the settings GET, which writes a row on first call.
 */
export const usePlayerMatchSummary = (
    username?: string | null,
    filters: Omit<MatchListFilters, "status"> = {},
    options?: { enabled?: boolean }
) =>
    useQuery({
        queryKey: matchDiaryKeys.playerSummary(username ?? "", filters),
        queryFn: () =>
            fetchPlayerMatchSummaryApi(username as string, {
                year: filters.year,
                sport_id: filters.sportId,
            }),
        enabled: Boolean(username) && (options?.enabled ?? true),
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60 * 5,
    })

/**
 * The stat catalog for one sport.
 *
 * An HOUR of staleTime, far longer than anything else here, because this is
 * CATALOG data: it changes when an admin seeds a new sport, never as a result
 * of anything a player does. Refetching it while somebody fills in a form would
 * be pure noise.
 */
export const useMatchStatFields = (
    sportId?: string | null,
    enabled = true
) =>
    useQuery({
        queryKey: matchDiaryKeys.statFields(sportId ?? ""),
        queryFn: () => fetchMatchStatFieldsApi(sportId as string),
        enabled: Boolean(sportId) && enabled,
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60 * 60,
    })

/**
 * The player's own diary settings — the showcase toggle and the streak.
 *
 * `enabled` is opt-out because the GET get-or-creates the row server-side:
 * firing it for someone who merely landed on a page would write a settings row
 * for a player who has never opened the diary.
 */
export const useMatchDiarySettings = (enabled = true) =>
    useQuery({
        queryKey: matchDiaryKeys.settings(),
        queryFn: fetchMatchDiarySettingsApi,
        enabled,
        retry: retryMatchDiaryQuery,
        staleTime: 1000 * 60 * 5,
    })

// ── Mutations ─────────────────────────────────────────────────

/**
 * Log a match, or schedule a fixture.
 *
 * Not optimistic. The server decides the entry's final shape in ways the client
 * cannot predict — the stats come back joined to their catalog rows, and a
 * played entry may have moved the streak — so writing a guess into the list
 * would mean rendering a row that changes under the user a moment later.
 */
export const useCreateMatch = () => {
    const toast = useToast()
    const qc = useQueryClient()

    return useMutation({
        mutationFn: (payload: CreateMatchPayload) => createMatchApi(payload),
        // Never paused offline: the sheet needs the failure, to queue the match.
        networkMode: "always",

        onError: (err) => {
            // No answer is not a failure the player has to read: the sheet
            // keeps the match on the phone and says so itself.
            if (isNoAnswer(err)) return
            toast.show({ title: getMatchDiaryErrorMessage(err), variant: "error" })
        },

        onSettled: () => {
            invalidateAfterMatchWrite(qc)
        },
    })
}

/**
 * Edit a match — including promoting a fixture to played, which is this same
 * call carrying `status`, `result`, `minutes_played`, `self_rating` and
 * `stats` together.
 *
 * That is exactly why this invalidates `upcoming` as well as the list: the
 * entry the player just filled in has left the fixture strip, and a stale
 * `upcoming` would keep telling them to log a match they have already logged.
 */
export const useUpdateMatch = () => {
    const toast = useToast()
    const qc = useQueryClient()

    return useMutation({
        mutationFn: ({
            matchId,
            payload,
        }: {
            matchId: string
            payload: UpdateMatchPayload
        }) => updateMatchApi(matchId, payload),
        networkMode: "always",

        onError: (err) => {
            if (isNoAnswer(err)) return
            toast.show({ title: getMatchDiaryErrorMessage(err), variant: "error" })
        },

        onSettled: () => {
            invalidateAfterMatchWrite(qc)
        },
    })
}

/**
 * Remove a match.
 *
 * Optimistic on the LIST only. Pulling the row immediately is what a delete
 * should feel like and it is trivially reversible on error, but the summary and
 * the streak are recomputed server-side from the whole history — guessing what
 * they become would mean showing a total that is subtly wrong, and a wrong
 * total is not something a user can spot and correct.
 *
 * The row leaving the list must not take the open detail modal with it: see
 * useMatchDetailState, which keeps a snapshot while this runs.
 */
export const useDeleteMatch = () => {
    const toast = useToast()
    const qc = useQueryClient()

    return useMutation({
        mutationFn: (matchId: string) => deleteMatchApi(matchId),

        onMutate: async (matchId) => {
            await qc.cancelQueries({ queryKey: matchDiaryKeys.lists() })

            const snapshots = qc.getQueriesData<{
                pages: MatchList[]
                pageParams: unknown[]
            }>({ queryKey: matchDiaryKeys.lists() })

            for (const [key] of snapshots) {
                qc.setQueryData<{ pages: MatchList[]; pageParams: unknown[] }>(
                    key,
                    (old) =>
                        // `entryLookup` sits under this prefix and has no pages.
                        old?.pages
                            ? {
                                ...old,
                                pages: old.pages.map((page) => ({
                                    ...page,
                                    count: Math.max(0, page.count - 1),
                                    results: page.results.filter(
                                        (entry) => entry.id !== matchId
                                    ),
                                })),
                            }
                            : old
                )
            }

            return { snapshots }
        },

        onError: (err, _matchId, ctx) => {
            for (const [key, data] of ctx?.snapshots ?? []) {
                qc.setQueryData(key, data)
            }
            toast.show({ title: getMatchDiaryErrorMessage(err), variant: "error" })
        },

        onSettled: () => {
            invalidateAfterMatchWrite(qc)
        },
    })
}

/**
 * Flip the showcase toggle.
 *
 * Optimistic with rollback, exactly as `useUpdateCVSettings` does it and for
 * the same reason: a switch that waits for a round trip before moving feels
 * broken, and this write is trivially reversible. The streak fields are left
 * alone in the optimistic patch — they are derived, and this endpoint cannot
 * change them.
 */
export const useUpdateMatchDiarySettings = () => {
    const toast = useToast()
    const qc = useQueryClient()
    const key = matchDiaryKeys.settings()

    return useMutation({
        mutationFn: (patch: MatchDiarySettingsPatch) =>
            updateMatchDiarySettingsApi(patch),

        onMutate: async (patch) => {
            await qc.cancelQueries({ queryKey: key })
            const previous = qc.getQueryData<MatchDiarySettings>(key)

            qc.setQueryData<MatchDiarySettings>(key, (old) => {
                if (!old) return old
                const { dismiss_showcase_prompt, ...rest } = patch
                return {
                    ...old,
                    ...rest,
                    // Either answer to the card is an answer: it goes at once.
                    ...(dismiss_showcase_prompt || patch.showcase_summary !== undefined
                        ? { should_prompt_showcase: false }
                        : {}),
                }
            })

            return { previous }
        },

        onError: (err, _patch, ctx) => {
            // Put the switch back exactly where it was, and say so. A switch
            // that silently stayed moved would tell a player their diary is
            // showcased when nobody can see it.
            if (ctx?.previous) qc.setQueryData(key, ctx.previous)
            toast.show({ title: getMatchDiaryErrorMessage(err), variant: "error" })
        },

        onSettled: () => {
            qc.invalidateQueries({ queryKey: key })
        },
    })
}
