/**
 * The server's own answers, read by this app's schemas.
 *
 * `contract.payloads.json` was saved from a real backend (a Pro player with
 * matches, a Free one with a fixture), not written by hand. A hand-written
 * payload agrees with the schema because the same person wrote both: that is how
 * `current_season` as text once hid the season overview from everybody. After
 * changing a payload on the backend, save it here again.
 */

import { expect, it } from "vitest"
import type { ZodType } from "zod"

import payloads from "./contract.payloads.json"
import {
    matchCardSchema,
    matchDiarySettingsSchema,
    matchEntrySchema,
    matchInsightsSchema,
    matchListSchema,
    matchStatFieldListSchema,
    matchSummarySchema,
    playerCardSchema,
    playerMatchSummarySchema,
    seasonCardSchema,
    seasonReportSchema,
    upcomingMatchListSchema,
} from "./types"

const SCHEMAS: Record<keyof typeof payloads, ZodType> = {
    entry: matchEntrySchema,
    fixture: matchEntrySchema,
    list: matchListSchema,
    upcoming: upcomingMatchListSchema,
    summary: matchSummarySchema,
    summaryEmpty: matchSummarySchema,
    summaryUser: playerMatchSummarySchema,
    settings: matchDiarySettingsSchema,
    statFields: matchStatFieldListSchema,
    insights: matchInsightsSchema,
    insightsLocked: matchInsightsSchema,
    report: seasonReportSchema,
    matchCard: matchCardSchema,
    seasonCard: seasonCardSchema,
    seasonCardEmpty: seasonCardSchema,
    playerCard: playerCardSchema,
}

it("says how many matches the goals speak for, wherever it adds them up", () => {
    // The schemas default it, for an older server: only this would notice it gone.
    const { insights, report, seasonCard, summary, summaryEmpty, summaryUser } = payloads
    const rows = [
        summary,
        summaryEmpty,
        summaryUser,
        report.totals,
        ...report.by_month,
        seasonCard.totals,
        ...insights.by_format,
        ...insights.by_venue_type,
        ...insights.head_to_head,
        insights.season_compare.this,
        insights.season_compare.last,
    ].filter((row) => row !== null)
    expect(rows.length).toBeGreaterThan(8)
    for (const row of rows) expect(row).toHaveProperty("scored_matches", expect.any(Number))
})

it.each(Object.keys(SCHEMAS) as (keyof typeof payloads)[])("%s", (name) => {
    const parsed = SCHEMAS[name].safeParse(payloads[name])
    expect(parsed.success ? [] : parsed.error.issues).toEqual([])
})
