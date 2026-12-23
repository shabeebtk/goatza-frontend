/** What the card and report endpoints answer, for the tests. */

import payloads from "../contract.payloads.json"
import {
    matchCardSchema,
    playerCardSchema,
    seasonCardSchema,
    seasonReportSchema,
    type MatchCardData,
    type MatchRow,
    type PlayerCardData,
    type SeasonCardData,
    type SeasonReport,
} from "../types"

const PLAYER = { name: "Aravind K", username: "aravind10", photo_url: null, position: "Striker" }

export const makeRow = (overrides: Partial<MatchRow> = {}): MatchRow => ({
    match_id: "m1",
    date: "2026-05-09",
    team: "Kochi United",
    opponent_name: "Riverside FC",
    competition_name: "District League",
    match_type: "league",
    match_type_label: "League",
    score_display: "3–1",
    result: "win",
    minutes_played: 90,
    goals: 2,
    assists: 1,
    self_rating: 4,
    highlights: ["player_of_match"],
    ...overrides,
})

const TOTALS = {
    matches: 2,
    wins: 1,
    draws: 0,
    losses: 1,
    minutes: 1790,
    goals: 2,
    assists: 1,
    goals_for: 3,
    goals_against: 3,
    scored_matches: 1,
    average_rating: 4,
}

const HIGHLIGHTS = {
    hat_tricks: 1,
    clean_sheets: 2,
    player_of_match: 1,
    captain: 0,
    penalty_wins: 0,
}

const FREE_DESIGNS = {
    allowed: ["classic"],
    all: ["classic", "pitch", "bold", "minimal"],
    can_hide_mark: false,
}

export const PRO_DESIGNS = { ...FREE_DESIGNS, allowed: FREE_DESIGNS.all, can_hide_mark: true }

export const makeMatchCard = (overrides: Partial<MatchCardData> = {}): MatchCardData =>
    matchCardSchema.parse({
        ...makeRow(),
        match_format: "eleven",
        match_format_label: "11-a-side",
        venue_type: "home",
        team_score: 3,
        opponent_score: 1,
        decided_on_penalties: false,
        team_penalties: null,
        opponent_penalties: null,
        player: PLAYER,
        designs: FREE_DESIGNS,
        ...overrides,
    })

export const makeSeasonCard = (overrides: Partial<SeasonCardData> = {}): SeasonCardData =>
    seasonCardSchema.parse({
        season: 2026,
        player: PLAYER,
        totals: TOTALS,
        highlights: HIGHLIGHTS,
        best_match: makeRow(),
        designs: FREE_DESIGNS,
        ...overrides,
    })

export const makeReport = (overrides: Partial<SeasonReport> = {}): SeasonReport =>
    seasonReportSchema.parse({
        season: 2026,
        player: PLAYER,
        teams: ["Kochi United"],
        totals: TOTALS,
        stats: [
            {
                field_id: "stat-goals",
                name: "Goals",
                name_singular: "Goal",
                unit: "",
                value_type: "integer",
                total: 2,
                per_90: 0.1,
            },
        ],
        highlights: HIGHLIGHTS,
        best_matches: [makeRow()],
        by_month: [{ ...TOTALS, month: "2026-05" }],
        matches: [
            makeRow(),
            makeRow({
                match_id: "m2",
                date: "2026-05-02",
                opponent_name: "Northgate",
                competition_name: "",
                score_display: null,
                result: "loss",
                goals: 0,
                assists: 0,
                minutes_played: null,
                self_rating: null,
                highlights: [],
            }),
        ],
        seasons: [2026, 2025],
        ...overrides,
    })

// ── The player card ───────────────────────────────────────────

type PlayerCardPlayer = PlayerCardData["player"]

export const PLAYER_CARD_FREE_DESIGNS = {
    allowed: ["ultimate"],
    all: ["ultimate", "black", "milestone", "scout", "retro"],
    can_hide_mark: false,
}

/**
 * The player card as the server answered it (a 16-match Gold season, saved in
 * contract.payloads.json), with `overrides` on top; `player` merges into the
 * player rather than replacing it.
 */
export const makePlayerCard = (
    overrides: Omit<Partial<PlayerCardData>, "player"> & { player?: Partial<PlayerCardPlayer> } = {}
): PlayerCardData => {
    const base = playerCardSchema.parse(payloads.playerCard)
    const { player, ...rest } = overrides
    return playerCardSchema.parse({ ...base, ...rest, player: { ...base.player, ...player } })
}

/** A season with nothing in it: no match, no moment, no badge. */
export const makeEmptyPlayerCard = (
    overrides: Omit<Partial<PlayerCardData>, "player"> & { player?: Partial<PlayerCardPlayer> } = {}
): PlayerCardData =>
    makePlayerCard({
        totals: {
            matches: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            minutes: 0,
            goals: 0,
            assists: 0,
            goals_for: 0,
            goals_against: 0,
            scored_matches: 0,
            average_rating: null,
        },
        highlights: { hat_tricks: 0, clean_sheets: 0, player_of_match: 0, captain: 0, penalty_wins: 0 },
        badges_earned: 0,
        rating: { average: null, rated_matches: 0, number: null },
        tier: null,
        tier_label: null,
        headline: { key: "matches", value: 0, label: "Matches" },
        milestones: [],
        milestone: null,
        ...overrides,
    })
