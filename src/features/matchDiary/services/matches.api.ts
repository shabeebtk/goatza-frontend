/**
 * Match diary API (backend: /matches/).
 *
 * Uses the shared axios instance, so every call already carries the JWT and the
 * active actor headers. Responses are unwrapped from the standard envelope
 * (`res.data.data`) and parsed through the feature schemas.
 *
 * ACTOR MATTERS. Every endpoint here is player-only and self-scoped: the server
 * refuses an organization actor outright (403, "Switch to your personal
 * account…") and refuses a coach or scout by role. There is no id or username
 * in any of the owner routes, so there is nothing to get wrong beyond being on
 * the right side of the AccountSwitcher. The one exception is
 * `fetchPlayerMatchSummaryApi`, which reads somebody ELSE's showcased summary.
 *
 * NOTE ON PATHS: none of these end in a slash. In production the client talks
 * to /api/<path> and Vercel rewrites it; a trailing slash 308s to the
 * slash-less form, Django APPEND_SLASHes back with a path-only Location, and
 * the browser resolves that against the frontend origin — the /api prefix is
 * gone and the call lands on the Next.js 404 page.
 */

import { isAxiosError } from "axios"
import { z } from "zod"

import api from "@/core/api/axios"
import { getApiErrorMessage } from "@/core/api/getApiErrorMessage"
import { FALLBACK_TIME_ZONE, deviceTimeZone } from "@/features/training/utils/localDate"
import {
    isScoreSet,
    matchDiarySettingsSchema,
    matchEntrySchema,
    matchInsightsSchema,
    matchListSchema,
    matchStatFieldListSchema,
    matchSummarySchema,
    myGoalsOf,
    normalizeVideoUrl,
    playerCardSchema,
    playerMatchSummarySchema,
    seasonReportSchema,
    upcomingMatchListSchema,
    type Appearance,
    type GoalMethod,
    type MatchDiarySettings,
    type MatchEntry,
    type MatchEntryFormValues,
    type MatchFormat,
    type MatchInsights,
    type MatchList,
    type MatchResult,
    type MatchStatFieldList,
    type MatchStatus,
    type MatchSummary,
    type MatchType,
    type PlayerCardData,
    type PlayerMatchSummary,
    type SeasonReport,
    type UpcomingMatchList,
    type VenueType,
} from "../types"

const BASE = "/matches"

// ── Payloads ──────────────────────────────────────────────────

/** One stat on the way in. The server names the key `stat_field_id`. */
export type MatchStatPayload = {
    stat_field_id: string
    value: number
}

/** A photo as a write names it. The list replaces the entry's whole set. */
export type MatchPhotoPayload = { url: string; public_id: string }

export type MatchGoalPayload = { method: GoalMethod; minute: number | null }

export type CreateMatchPayload = {
    /**
     * The phone's own UUID for this entry. Sending the same one again answers
     * 200 with the stored entry, so a retry never logs a match twice.
     */
    client_ref?: string
    /** IANA name; which day "the day after the match" is, for the reminder. */
    timezone?: string
    sport: string
    /** ISO date, `YYYY-MM-DD`. */
    date: string
    status?: MatchStatus
    kickoff_time?: string | null
    career_entry?: string | null
    team_name?: string
    opponent_name?: string
    team_score?: number | null
    opponent_score?: number | null
    decided_on_penalties?: boolean
    team_penalties?: number | null
    opponent_penalties?: number | null
    /** Ignored by the server whenever there is a score. */
    result?: MatchResult
    match_type?: MatchType
    match_format?: MatchFormat
    venue_type?: VenueType | ""
    competition_name?: string
    venue?: string
    appearance?: Appearance | ""
    minutes_played?: number | null
    position?: string | null
    is_captain?: boolean
    is_player_of_match?: boolean
    self_rating?: number | null
    notes?: string
    video_url?: string
    photos?: MatchPhotoPayload[]
    goals?: MatchGoalPayload[]
    stats?: MatchStatPayload[]
}

/**
 * PATCH body. Every field is optional and the server distinguishes "absent"
 * from "sent as null" — most sharply on `stats`:
 *   - omit `stats`        → leave the logged stats exactly as they are
 *   - send an array       → REPLACE the whole set with it
 *   - send `[]`           → clear them
 * `undefined` keys are dropped by JSON serialization, which is exactly the
 * "absent" case, so a partial object here does the right thing.
 */
export type UpdateMatchPayload = Omit<Partial<CreateMatchPayload>, "client_ref" | "timezone">

export type MatchDiarySettingsPatch = {
    showcase_summary?: boolean
    /** "Not now" on the showcase card. It isn't asked again. */
    dismiss_showcase_prompt?: true
}

export type FetchMatchesParams = {
    status?: MatchStatus
    year?: number
    sport_id?: string
    limit?: number
    offset?: number
}

// ── Form → payload ────────────────────────────────────────────

/**
 * A form value that may be blank → the number or null the API expects.
 * `Number("")` is 0, which would quietly log a 0-minute match, so the blank
 * check has to come first.
 */
const optionalNumber = (value: string): number | null => {
    const trimmed = value.trim()
    if (!trimmed) return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
}

/**
 * Only the stats the player actually filled in. A blank input is "not logged",
 * which is a genuinely different fact from a logged zero — the summary counts
 * the two separately (`zero_count` is what makes clean sheets work), so
 * sending 0 for every untouched field would fabricate clean sheets nobody kept.
 */
const filledStats = (
    stats: MatchEntryFormValues["stats"]
): MatchStatPayload[] =>
    stats
        .filter((stat) => stat.value.trim() !== "")
        .map((stat) => ({
            stat_field_id: stat.stat_field_id,
            value: Number(stat.value),
        }))

/**
 * The goal rows worth sending: those that say how, and never more than the
 * player's own goals (the server refuses that). A row left untouched says
 * nothing and is left out.
 */
const goalDetails = (
    values: MatchEntryFormValues,
    goalsFieldId: string | undefined
): MatchGoalPayload[] =>
    values.goals
        .slice(0, myGoalsOf(values, goalsFieldId))
        .flatMap((goal) =>
            goal.method
                ? [{ method: goal.method, minute: optionalNumber(goal.minute) }]
                : []
        )

export type MatchPayloadExtras = {
    /** The sport's Goals stat; without it no goal details are sent. */
    goalsFieldId?: string
    /**
     * The whole photo set, in order. Leave it out when nothing about the photos
     * changed: an absent key leaves them alone, `[]` removes them all.
     */
    photos?: MatchPhotoPayload[]
}

/**
 * Turn form values into a body: the WHOLE form, not a diff, for a create and
 * an update alike. That is what makes promotion one call: a fixture opened in
 * the form and saved as played carries the status, the score, the minutes, the
 * rating and the stats together.
 *
 * A SCHEDULED match is sent stripped: the form's superRefine already refuses a
 * fixture carrying a result, but a client that somehow got past it would be
 * rejected by the server AND by a database constraint, and a 400 the user
 * cannot act on is worse than sending what a fixture actually is.
 */
const toMatchPayload = (
    values: MatchEntryFormValues,
    { goalsFieldId, photos }: MatchPayloadExtras
): CreateMatchPayload => {
    const fixture: CreateMatchPayload = {
        sport: values.sport,
        date: values.date,
        status: values.status,
        kickoff_time: values.kickoff_time || null,
        career_entry: values.career_entry || null,
        // One team, not two: a picked club says it by itself.
        team_name: values.career_entry ? "" : values.team_name.trim(),
        opponent_name: values.opponent_name.trim(),
        match_type: values.match_type,
        match_format: values.match_format,
        venue_type: values.venue_type,
        competition_name: values.competition_name.trim(),
        venue: values.venue.trim(),
        position: values.position || null,
        notes: values.notes.trim(),
        ...(photos ? { photos } : {}),
    }

    if (values.status === "scheduled") return fixture

    const scored = isScoreSet(values)
    const teamScore = optionalNumber(values.team_score)
    const opponentScore = optionalNumber(values.opponent_score)
    // Only a level match has a shoot-out. One left on from before the score
    // changed goes with it.
    const penalties = scored && teamScore === opponentScore && values.decided_on_penalties

    return {
        ...fixture,
        team_score: teamScore,
        opponent_score: opponentScore,
        decided_on_penalties: penalties,
        team_penalties: penalties ? optionalNumber(values.team_penalties) : null,
        opponent_penalties: penalties ? optionalNumber(values.opponent_penalties) : null,
        ...(scored ? {} : { result: values.result }),
        appearance: values.appearance,
        minutes_played: optionalNumber(values.minutes_played),
        is_captain: values.is_captain,
        is_player_of_match: values.is_player_of_match,
        self_rating: values.self_rating,
        video_url: normalizeVideoUrl(values.video_url),
        goals: goalDetails(values, goalsFieldId),
        stats: filledStats(values.stats),
    }
}

/** A create body. `client_ref` is the entry's id on this phone, made once per log. */
export const toCreateMatchPayload = (
    values: MatchEntryFormValues,
    { clientRef, ...extras }: MatchPayloadExtras & { clientRef?: string } = {}
): CreateMatchPayload => ({
    ...(clientRef ? { client_ref: clientRef } : {}),
    timezone: deviceTimeZone() ?? FALLBACK_TIME_ZONE,
    ...toMatchPayload(values, extras),
})

/** A PATCH body. */
export const toUpdateMatchPayload = (
    values: MatchEntryFormValues,
    extras: MatchPayloadExtras = {}
): UpdateMatchPayload => toMatchPayload(values, extras)

// ── Calls: the owner's own diary ──────────────────────────────

/** The signed-in player's diary, newest match first. */
export const fetchMatchesApi = async (
    params: FetchMatchesParams = {}
): Promise<MatchList> => {
    const res = await api.get(`${BASE}/list`, {
        params: {
            ...(params.status ? { status: params.status } : {}),
            ...(params.year ? { year: params.year } : {}),
            ...(params.sport_id ? { sport_id: params.sport_id } : {}),
            ...(params.limit !== undefined ? { limit: params.limit } : {}),
            ...(params.offset ? { offset: params.offset } : {}),
        },
    })
    return matchListSchema.parse(res.data.data)
}

/**
 * Fixtures, NEXT ONE FIRST — the opposite order to the diary.
 *
 * Deliberately still includes fixtures whose date has passed, flagged
 * `is_overdue`. Those are the whole point: an unlogged fixture is the one
 * thing that reliably brings a player back to the diary.
 */
export const fetchUpcomingMatchesApi = async (
    limit?: number
): Promise<UpcomingMatchList> => {
    const res = await api.get(`${BASE}/upcoming`, {
        params: limit !== undefined ? { limit } : undefined,
    })
    return upcomingMatchListSchema.parse(res.data.data)
}

export const fetchMatchSummaryApi = async (params: {
    year?: number
    sport_id?: string
} = {}): Promise<MatchSummary> => {
    const res = await api.get(`${BASE}/summary`, {
        params: {
            ...(params.year ? { year: params.year } : {}),
            ...(params.sport_id ? { sport_id: params.sport_id } : {}),
        },
    })
    return matchSummarySchema.parse(res.data.data)
}

/**
 * Another player's summary, when they have switched their showcase on.
 *
 * 404 covers every refusal — showcase off, not a player, deactivated, typo —
 * and that is deliberate server-side, so there is nothing here that can tell
 * them apart either. Treat a 404 as "no summary to show", not as an error.
 */
export const fetchPlayerMatchSummaryApi = async (
    username: string,
    params: { year?: number; sport_id?: string } = {}
): Promise<PlayerMatchSummary> => {
    const res = await api.get(
        `${BASE}/summary/${encodeURIComponent(username)}`,
        {
            params: {
                ...(params.year ? { year: params.year } : {}),
                ...(params.sport_id ? { sport_id: params.sport_id } : {}),
            },
        }
    )
    return playerMatchSummarySchema.parse(res.data.data)
}

/**
 * Advanced stats (Pro: person.match_stats), as the PERSON: the diary is theirs
 * whichever account they are switched to. Locked is a 200 with the count only.
 * No `season` reads as every season, the same as the page with no year picked.
 */
export const fetchMatchInsightsApi = async (params: {
    season?: number
    sport_id?: string
} = {}): Promise<MatchInsights> => {
    const res = await api.get(`${BASE}/insights`, {
        actor: { type: "user" },
        params: {
            season: params.season ?? "all",
            ...(params.sport_id ? { sport_id: params.sport_id } : {}),
        },
    })
    return matchInsightsSchema.parse(res.data.data)
}

/** One year, ready to print. 403 `plan_required` without person.match_report. */
export const fetchSeasonReportApi = async (season?: number): Promise<SeasonReport> => {
    const res = await api.get(`${BASE}/report`, {
        actor: { type: "user" },
        params: { season },
    })
    return seasonReportSchema.parse(res.data.data)
}

/**
 * The player card's numbers for one season: what the share sheet needs to know
 * which looks it can offer (none without a match, no Milestone without a
 * moment) and which the plan includes. The image itself is /card/player.
 */
export const fetchPlayerCardApi = async (season: number, sportId?: string): Promise<PlayerCardData> => {
    const res = await api.get(`${BASE}/card/player`, {
        actor: { type: "user" },
        params: { season, sport_id: sportId || undefined },
    })
    return playerCardSchema.parse(res.data.data)
}

/** The same year as a spreadsheet, one row a match. Same plan rule. */
export const downloadMatchesCsvApi = async (season: number): Promise<Blob> => {
    const res = await api.get(`${BASE}/export.csv`, {
        actor: { type: "user" },
        params: { season },
        responseType: "blob",
    })
    return res.data as Blob
}

/**
 * One match by id, whatever its status: a "Best" link, a reminder's
 * `/matches?log=<id>`. Null when it is gone or was never this player's (the
 * server answers one 404 for both). As the person, like the insights.
 */
export const fetchMatchApi = async (matchId: string): Promise<MatchEntry | null> => {
    try {
        const res = await api.get(`${BASE}/${encodeURIComponent(matchId)}`, {
            actor: { type: "user" },
        })
        return matchEntrySchema.parse(res.data.data)
    } catch (err) {
        if (isMatchDiaryNotFound(err)) return null
        throw err
    }
}

/** The stats a player can log for one sport — what the quick-add form is built from. */
export const fetchMatchStatFieldsApi = async (
    sportId: string
): Promise<MatchStatFieldList> => {
    const res = await api.get(`${BASE}/stat-fields`, {
        params: { sport_id: sportId },
    })
    return matchStatFieldListSchema.parse(res.data.data)
}

/**
 * How long a save may run before the sheet stops waiting for it.
 *
 * The api client has no timeout of its own, so a request the network lost (a
 * phone locked mid-save, Wi-Fi handing over to mobile data) never settled, and
 * the sheet said "Saving…" for ever with the form locked. A save normally takes
 * well under a second; this is only there to end a request that will never
 * answer. Re-sent with the request after a token refresh, so each try gets it.
 */
export const MATCH_WRITE_TIMEOUT_MS = 30_000

export const createMatchApi = async (
    payload: CreateMatchPayload
): Promise<MatchEntry> => {
    const res = await api.post(`${BASE}/create`, payload, {
        timeout: MATCH_WRITE_TIMEOUT_MS,
        // The queue sends in the background, whatever account is active by then.
        actor: { type: "user" },
    })
    return matchEntrySchema.parse(res.data.data)
}

export const updateMatchApi = async (
    matchId: string,
    payload: UpdateMatchPayload
): Promise<MatchEntry> => {
    const res = await api.patch(`${BASE}/${matchId}/update`, payload, {
        timeout: MATCH_WRITE_TIMEOUT_MS,
        actor: { type: "user" },
    })
    return matchEntrySchema.parse(res.data.data)
}

/** Soft delete — the row survives server-side, but nothing reads it back. */
export const deleteMatchApi = async (matchId: string): Promise<void> => {
    await api.delete(`${BASE}/${matchId}`)
}

// ── Calls: settings ───────────────────────────────────────────

/**
 * The player's diary settings.
 *
 * NOTE: this GET get-or-creates the row server-side, so it writes on first
 * call. Fine for a settings screen the owner opened on purpose; do not fire it
 * speculatively for someone who merely looked at a profile.
 */
export const fetchMatchDiarySettingsApi =
    async (): Promise<MatchDiarySettings> => {
        const res = await api.get(`${BASE}/settings`)
        return matchDiarySettingsSchema.parse(res.data.data)
    }

export const updateMatchDiarySettingsApi = async (
    patch: MatchDiarySettingsPatch
): Promise<MatchDiarySettings> => {
    const res = await api.patch(`${BASE}/settings`, patch)
    return matchDiarySettingsSchema.parse(res.data.data)
}

// ── Error copy ────────────────────────────────────────────────

/**
 * The backend already writes human error messages ("A scheduled match cannot
 * have a result. Add those when you mark it as played.", "Only players have a
 * match diary. Your account role is coach."), so this passes them through and
 * only supplies a diary-flavoured fallback.
 *
 * Two things are deliberately NEVER shown to a user:
 *   - axios's own "Request failed with status code 404" (getApiErrorMessage
 *     already refuses to return it — a bare 404 means our routing is wrong,
 *     which is not something the user can act on)
 *   - a Zod parse failure, whose message is a multi-line JSON dump. A response
 *     that doesn't match the schema is a wiring bug; the user gets the fallback
 *     and we keep the detail in the console.
 */
export const getMatchDiaryErrorMessage = (
    err: unknown,
    fallback = "Something went wrong with your match diary. Please try again."
): string => {
    if (err instanceof z.ZodError) return fallback
    if (isRequestTimeout(err)) return MATCH_SAVE_TIMEOUT_MESSAGE
    return getApiErrorMessage(err, fallback)
}

/**
 * What a save that ran out of time says. It may have reached the server and
 * only the answer was lost, so a straight "try again" could log the match
 * twice: the diary underneath is refetched either way, and that is where to
 * look.
 */
export const MATCH_SAVE_TIMEOUT_MESSAGE =
    "Saving is taking too long. Check your connection, and check your diary before you try again: it may already be saved."

/**
 * The request got no answer at all: offline, a dropped connection, a timeout.
 * A save that ends this way is kept on the phone and sent again (the pending
 * queue). Anything the server DID answer is not one of these: a 400 belongs in
 * the form, where the player can fix it.
 */
export const isNoAnswer = (err: unknown): boolean =>
    isAxiosError(err) && !err.response && err.code !== "ERR_CANCELED"

/**
 * True when axios gave up on a request because of its `timeout`. ECONNABORTED
 * is also what a plain abort carries ("Request aborted"), so the message is
 * what tells the two apart.
 */
export const isRequestTimeout = (err: unknown): boolean =>
    isAxiosError(err) &&
    !err.response &&
    (err.code === "ETIMEDOUT" ||
        (err.code === "ECONNABORTED" && /timeout/i.test(err.message)))

/** True for the 403 a coach, a scout or an org actor gets on every endpoint. */
export const isMatchDiaryForbidden = (err: unknown): boolean =>
    isAxiosError(err) && err.response?.status === 403

/** True for the 404 the summary answers with when there is nothing to show. */
export const isMatchDiaryNotFound = (err: unknown): boolean =>
    isAxiosError(err) && err.response?.status === 404

/**
 * Retry policy for the diary's reads.
 *
 * A 4xx here is a settled answer — the wrong role, a filter the server refused,
 * a diary that is not showcased — and retrying it three times only delays the
 * message the user needs to read. Everything else (a dropped connection, a 5xx)
 * gets the usual couple of attempts.
 */
export const retryMatchDiaryQuery = (failureCount: number, err: unknown) => {
    if (isAxiosError(err)) {
        const status = err.response?.status
        if (status && status >= 400 && status < 500) return false
    }
    return failureCount < 2
}
