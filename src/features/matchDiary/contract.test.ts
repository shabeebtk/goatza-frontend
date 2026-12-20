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
}

it.each(Object.keys(SCHEMAS) as (keyof typeof payloads)[])("%s", (name) => {
    const parsed = SCHEMAS[name].safeParse(payloads[name])
    expect(parsed.success ? [] : parsed.error.issues).toEqual([])
})
