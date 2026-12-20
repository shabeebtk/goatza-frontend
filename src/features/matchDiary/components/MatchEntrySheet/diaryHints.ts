/**
 * What the diary already knows, read out of the React Query cache: the teams a
 * player turns out for, who they have played, the competitions they are in.
 *
 * Deliberately NOT an endpoint. Everything here is a nicety (a chip, a
 * pre-picked select), so it is worth exactly as much as it costs, and a request
 * the player waits for is more than it is worth. With a cold cache the form
 * opens with plain defaults.
 */

import type { InfiniteData, QueryClient } from "@tanstack/react-query"

import { matchDiaryKeys } from "../../hooks/useMatchDiary"
import type { MatchEntry, MatchFormat, MatchList, MatchType } from "../../types"

/** How many previous opponents the chip row offers before it gets noisy. */
const OPPONENT_LIMIT = 8
const COMPETITION_LIMIT = 5
const TEAM_LIMIT = 4

/** A team as the form stores it: a career club's id, or a typed name. */
export type TeamChoice = { careerEntry: string; name: string }

export type SportHints = {
    /** Distinct teams, most recent first. */
    teams: TeamChoice[]
    matchType: MatchType | null
    matchFormat: MatchFormat | null
}

export type DiaryHints = {
    opponents: string[]
    competitions: string[]
    /** By sport: a cricket side is no suggestion for a football match. */
    bySport: Record<string, SportHints>
}

export const NO_SPORT_HINTS: SportHints = { teams: [], matchType: null, matchFormat: null }

/** The first `limit` distinct non-blank values, whatever their case. */
const distinct = (values: string[], limit: number): string[] => {
    const seen = new Set<string>()
    const kept: string[] = []
    for (const value of values) {
        const name = value.trim()
        const key = name.toLowerCase()
        if (!name || seen.has(key)) continue
        seen.add(key)
        kept.push(name)
        if (kept.length >= limit) break
    }
    return kept
}

const sportHints = (entries: MatchEntry[]): SportHints => {
    const teams: TeamChoice[] = []
    for (const entry of entries) {
        const name = entry.team_display.trim()
        if (!name || teams.some((team) => team.name.toLowerCase() === name.toLowerCase())) continue
        teams.push({ careerEntry: entry.career_entry?.id ?? "", name })
        if (teams.length >= TEAM_LIMIT) break
    }
    return {
        teams,
        matchType: entries[0]?.match_type ?? null,
        matchFormat: entries[0]?.match_format ?? null,
    }
}

export const readDiaryHints = (qc: QueryClient): DiaryHints => {
    const cached = qc.getQueriesData<InfiniteData<MatchList>>({
        queryKey: matchDiaryKeys.lists(),
    })

    // Several cached filter combinations can hold the same match; sorting by
    // date puts the newest first whichever page it came off. A match looked up
    // by id sits under the same prefix and has no pages.
    const entries = cached
        .flatMap(([, data]) => data?.pages?.flatMap((page) => page.results) ?? [])
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))

    const bySport: Record<string, SportHints> = {}
    for (const sportId of new Set(entries.map((entry) => entry.sport.id))) {
        bySport[sportId] = sportHints(entries.filter((entry) => entry.sport.id === sportId))
    }

    return {
        opponents: distinct(entries.map((entry) => entry.opponent_name), OPPONENT_LIMIT),
        competitions: distinct(
            entries.map((entry) => entry.competition_name),
            COMPETITION_LIMIT
        ),
        bySport,
    }
}
