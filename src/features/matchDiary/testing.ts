/**
 * Rows for the diary's tests, built through the response schemas: a field the
 * API gains with a default is filled in here too, so a test only names what it
 * is about.
 */

import { AxiosError, AxiosHeaders } from "axios"

import {
    matchEntrySchema,
    matchStatFieldSchema,
    matchSummarySchema,
    upcomingMatchSchema,
    type MatchEntry,
    type MatchEntryStat,
    type MatchStatField,
    type MatchStatFieldList,
    type MatchSummary,
    type UpcomingMatch,
} from "./types"

export const FOOTBALL = { id: "sport-1", name: "Football", icon_name: "", icon_url: "" }
export const CRICKET = { id: "sport-2", name: "Cricket", icon_name: "", icon_url: "" }

export const makeStatField = (overrides: Partial<MatchStatField> = {}): MatchStatField =>
    matchStatFieldSchema.parse({
        id: "stat-goals",
        name: "Goals",
        name_singular: "Goal",
        short_label: "G",
        unit: "",
        value_type: "integer",
        is_primary: true,
        order: 1,
        position_ids: [],
        ...overrides,
    })

export const FOOTBALL_STATS: MatchStatFieldList = {
    count: 4,
    score_required: true,
    results: [
        makeStatField(),
        makeStatField({
            id: "stat-assists",
            name: "Assists",
            name_singular: "Assist",
            short_label: "A",
            order: 2,
        }),
        makeStatField({
            id: "stat-shots",
            name: "Shots on target",
            name_singular: "Shot on target",
            short_label: "SOT",
            order: 3,
        }),
        makeStatField({
            id: "stat-distance",
            name: "Distance covered",
            name_singular: "",
            short_label: "DIST",
            unit: "km",
            value_type: "decimal",
            is_primary: false,
            order: 4,
        }),
    ],
}

export const CRICKET_STATS: MatchStatFieldList = {
    count: 2,
    score_required: false,
    results: [
        makeStatField({
            id: "stat-runs",
            name: "Runs scored",
            name_singular: "Run scored",
            short_label: "R",
        }),
        makeStatField({
            id: "stat-balls",
            name: "Balls bowled",
            name_singular: "Ball bowled",
            short_label: "BB",
            is_primary: false,
            order: 2,
        }),
    ],
}

/** A logged stat off the football catalog: `logged("Goals", 2)`. */
export const logged = (name: string, value: number): MatchEntryStat => {
    const field = [...FOOTBALL_STATS.results, ...CRICKET_STATS.results].find(
        (row) => row.name === name
    )
    if (!field) throw new Error(`No stat called ${name}`)
    return {
        stat_field_id: field.id,
        name: field.name,
        name_singular: field.name_singular,
        short_label: field.short_label,
        unit: field.unit,
        value_type: field.value_type,
        is_primary: field.is_primary,
        value,
    }
}

/** A played 3–1 win, unless told otherwise. */
export const makeEntry = (overrides: Partial<MatchEntry> = {}): MatchEntry =>
    matchEntrySchema.parse({
        id: "match-1",
        sport: FOOTBALL,
        status: "played",
        date: "2026-05-09",
        kickoff_time: null,
        opponent_name: "Riverside FC",
        team_name: "Kochi United",
        team_display: "Kochi United",
        match_type: "league",
        team_score: 3,
        opponent_score: 1,
        score_display: "3–1",
        result: "win",
        minutes_played: null,
        position: null,
        self_rating: null,
        notes: "",
        career_entry: null,
        photo_url: "",
        stats: [],
        created_at: "2026-05-09T18:00:00Z",
        updated_at: "2026-05-09T18:00:00Z",
        ...overrides,
    })

/** Logged before the diary kept scores: a result, and nothing to show it with. */
export const makeOldEntry = (overrides: Partial<MatchEntry> = {}): MatchEntry =>
    makeEntry({ team_score: null, opponent_score: null, score_display: null, ...overrides })

export const makeFixtureEntry = (overrides: Partial<MatchEntry> = {}): MatchEntry =>
    makeEntry({
        status: "scheduled",
        team_score: null,
        opponent_score: null,
        score_display: null,
        result: "na",
        ...overrides,
    })

export const makeUpcoming = (overrides: Partial<UpcomingMatch> = {}): UpcomingMatch =>
    upcomingMatchSchema.parse({
        id: "fixture-1",
        date: "2026-05-09",
        kickoff_time: null,
        opponent_name: "Riverside FC",
        team_name: "",
        team_display: "",
        match_type: "league",
        sport: FOOTBALL,
        position: null,
        is_overdue: false,
        ...overrides,
    })

export const makeSummary = (overrides: Partial<MatchSummary> = {}): MatchSummary =>
    matchSummarySchema.parse({
        total_matches: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        minutes_total: 0,
        average_rating: null,
        form: [],
        stats: [],
        ...overrides,
    })

/** The server answered, with this status and envelope. */
export const httpError = (status: number, data: object = {}): AxiosError => {
    const config = { headers: new AxiosHeaders() }
    return new AxiosError("Request failed", AxiosError.ERR_BAD_REQUEST, config, null, {
        status,
        statusText: "",
        headers: {},
        config,
        data,
    })
}

/** No answer at all: the phone lost its signal. */
export const networkError = (): AxiosError => new AxiosError("Network Error", AxiosError.ERR_NETWORK)
