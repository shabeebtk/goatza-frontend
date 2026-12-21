/**
 * The match entry form's rules, tested where they are decided.
 *
 * Three things here are easy to get subtly wrong and impossible to notice from
 * the outside:
 *
 *   1. Stat input. An INTEGER field that "strips the dot" turns a typed 2.5
 *      into 25 — a number the player never entered, in a season total they
 *      will later be asked to defend.
 *   2. The date rules. The past-fixture rule has to NOT fire on an overdue
 *      fixture, which is the exact row the diary keeps nagging them to log.
 *   3. The score. Both sides, or no save; a shootout only when it is level.
 *   4. Empty stats. "" is "not logged" and must never reach the wire as a 0 —
 *      the summary's zero_count is what makes clean sheets mean anything.
 */

import { describe, expect, it } from "vitest"

import {
    sanitizeStatInput,
    stepStatValue,
} from "./components/MatchEntrySheet/StatInputRow"
import {
    minutesFor,
    sameFormValues,
    sanitizeScore,
    splitStats,
    statCaps,
    stepScore,
    stintCoversDate,
    teamChoices,
} from "./components/MatchEntrySheet/formLogic"
import { toCreateMatchPayload, toUpdateMatchPayload } from "./services/matches.api"
import {
    CRICKET_STATS,
    FOOTBALL_STATS,
    logged,
    makeEntry,
    makeOldEntry,
    makeStatField,
    makeUpcoming,
} from "./testing"
import {
    GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE,
    GOALS_OVER_SCORE_MESSAGE,
    SCORE_REQUIRED_MESSAGE,
    emptyMatchEntryForm,
    makeMatchEntryFormSchema,
    matchEntryToForm,
    resultFromScore,
    todayIso,
    upcomingMatchToForm,
} from "./types"

// ── Fixtures ──────────────────────────────────────────────────

const INTEGER_FIELD = makeStatField()
const DECIMAL_FIELD = makeStatField({
    id: "stat-2",
    name: "Distance covered",
    unit: "km",
    value_type: "decimal",
})

/** A local `YYYY-MM-DD` offset from today — same clock `todayIso` reads. */
const dayOffset = (days: number): string => {
    const date = new Date()
    date.setDate(date.getDate() + days)
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-")
}

const playedForm = (overrides = {}) =>
    emptyMatchEntryForm({
        sport: "sport-1",
        date: todayIso(),
        team_score: "3",
        opponent_score: "1",
        ...overrides,
    })

/** A form with nothing on it that only a played match has. */
const fixtureForm = (overrides = {}) =>
    playedForm({ status: "scheduled", team_score: "", opponent_score: "", ...overrides })

// ── Stat input ────────────────────────────────────────────────

describe("sanitizeStatInput", () => {
    it("refuses a decimal on an integer stat and keeps what was there", () => {
        // The failure this guards: "strip the dot" would give "25".
        expect(sanitizeStatInput("2.5", "2", INTEGER_FIELD)).toEqual({
            value: "2",
            note: "Goals is a whole number.",
        })
    })

    it("accepts whole numbers on an integer stat", () => {
        expect(sanitizeStatInput("12", "1", INTEGER_FIELD)).toEqual({
            value: "12",
            note: null,
        })
    })

    it("keeps one decimal place and says when it trimmed one", () => {
        expect(sanitizeStatInput("10.5", "10", DECIMAL_FIELD)).toEqual({
            value: "10.5",
            note: null,
        })
        expect(sanitizeStatInput("10.55", "10.5", DECIMAL_FIELD)).toEqual({
            value: "10.5",
            note: "One decimal place.",
        })
    })

    it("reads a comma keypad as a decimal point", () => {
        expect(sanitizeStatInput("8,5", "8", DECIMAL_FIELD).value).toBe("8.5")
    })

    it("leads a bare decimal with a zero", () => {
        expect(sanitizeStatInput(".5", "", DECIMAL_FIELD).value).toBe("0.5")
    })

    it("drops anything that isn't a number without comment", () => {
        expect(sanitizeStatInput("2a", "2", INTEGER_FIELD)).toEqual({
            value: "2",
            note: null,
        })
        expect(sanitizeStatInput("-3", "2", INTEGER_FIELD).value).toBe("2")
    })

    it("always allows clearing the field", () => {
        expect(sanitizeStatInput("", "7", INTEGER_FIELD)).toEqual({
            value: "",
            note: null,
        })
    })
})

describe("stepStatValue", () => {
    it("logs two goals in two taps", () => {
        const once = stepStatValue("", INTEGER_FIELD, 1)
        expect(once).toBe("1")
        expect(stepStatValue(once, INTEGER_FIELD, 1)).toBe("2")
    })

    it("steps a decimal stat by a half", () => {
        expect(stepStatValue("", DECIMAL_FIELD, 1)).toBe("0.5")
        expect(stepStatValue("10", DECIMAL_FIELD, 1)).toBe("10.5")
    })

    it("keeps zero reachable but clears below it", () => {
        expect(stepStatValue("1", INTEGER_FIELD, -1)).toBe("0")
        expect(stepStatValue("0", INTEGER_FIELD, -1)).toBe("")
    })

    it("stepping down from empty stays empty", () => {
        expect(stepStatValue("", INTEGER_FIELD, -1)).toBe("")
    })

    it("will not step past the column's ceiling", () => {
        expect(stepStatValue("999999.99", DECIMAL_FIELD, 1)).toBe("999999.99")
    })
})

// ── Dates and modes ───────────────────────────────────────────

describe("match entry date rules", () => {
    const schema = makeMatchEntryFormSchema()
    const existingFixtureSchema = makeMatchEntryFormSchema({
        isExistingFixture: true,
    })

    it("refuses a played match dated in the future", () => {
        const result = schema.safeParse(playedForm({ date: dayOffset(1) }))
        expect(result.success).toBe(false)
        expect(result.error?.issues[0]?.path).toEqual(["date"])
    })

    it("accepts a played match dated today or earlier", () => {
        expect(schema.safeParse(playedForm({ date: todayIso() })).success).toBe(
            true
        )
        expect(
            schema.safeParse(playedForm({ date: dayOffset(-7) })).success
        ).toBe(true)
    })

    it("refuses a NEW fixture dated in the past", () => {
        const result = schema.safeParse(
            fixtureForm({ date: dayOffset(-1) })
        )
        expect(result.success).toBe(false)
        expect(result.error?.issues[0]?.path).toEqual(["date"])
    })

    it("accepts an EXISTING fixture dated in the past — that is what overdue means", () => {
        const result = existingFixtureSchema.safeParse(
            fixtureForm({ date: dayOffset(-9) })
        )
        expect(result.success).toBe(true)
    })
})

describe("match entry field rules", () => {
    const schema = makeMatchEntryFormSchema()

    it("refuses minutes that are not a whole, non-negative number", () => {
        for (const minutes of ["45.5", "-10", "ninety"]) {
            const result = schema.safeParse(playedForm({ minutes_played: minutes }))
            expect(result.success, minutes).toBe(false)
        }

        expect(schema.safeParse(playedForm({ minutes_played: "90" })).success).toBe(true)
        expect(schema.safeParse(playedForm({ minutes_played: "" })).success).toBe(true)
    })

    it("holds the self rating to 1-5, and lets it be unset", () => {
        expect(schema.safeParse(playedForm({ self_rating: 0 })).success).toBe(false)
        expect(schema.safeParse(playedForm({ self_rating: 6 })).success).toBe(false)
        expect(schema.safeParse(playedForm({ self_rating: 3 })).success).toBe(true)
        expect(schema.safeParse(playedForm({ self_rating: null })).success).toBe(true)
    })

    it("refuses a stat value that is negative or past the column's ceiling", () => {
        const withStat = (value: string) =>
            schema.safeParse(
                playedForm({ stats: [{ stat_field_id: "stat-1", value }] })
            )

        expect(withStat("-1").success).toBe(false)
        expect(withStat("1000000").success).toBe(false)
        expect(withStat("2").success).toBe(true)
        expect(withStat("").success).toBe(true)
    })

    it("refuses a fixture carrying anything only a played match can have", () => {
        const fixture = (overrides: object) =>
            schema.safeParse(fixtureForm({ date: dayOffset(3), ...overrides }))

        expect(fixture({ result: "win" }).success).toBe(false)
        expect(fixture({ team_score: "2", opponent_score: "1" }).success).toBe(false)
        expect(fixture({ minutes_played: "90" }).success).toBe(false)
        expect(fixture({ self_rating: 4 }).success).toBe(false)
        expect(
            fixture({ stats: [{ stat_field_id: "stat-1", value: "2" }] }).success
        ).toBe(false)
        expect(fixture({}).success).toBe(true)
    })
})

// ── Form → payload ────────────────────────────────────────────

describe("toCreateMatchPayload", () => {
    it("drops the stats the player left blank rather than sending zeros", () => {
        const payload = toCreateMatchPayload(
            playedForm({
                stats: [
                    { stat_field_id: "stat-1", value: "2" },
                    { stat_field_id: "stat-2", value: "" },
                    { stat_field_id: "stat-3", value: "0" },
                ],
            })
        )

        // A logged 0 stays — it is the clean sheet. A blank never becomes one.
        expect(payload.stats).toEqual([
            { stat_field_id: "stat-1", value: 2 },
            { stat_field_id: "stat-3", value: 0 },
        ])
    })

    it("sends the score and leaves the result to the server", () => {
        const payload = toCreateMatchPayload(playedForm({ result: "loss" }), { clientRef: "ref-1" })
        expect(payload).toMatchObject({ client_ref: "ref-1", team_score: 3, opponent_score: 1 })
        expect(payload).not.toHaveProperty("result")
        expect(payload.timezone).toBeTruthy()
    })

    it("sends the picked result when the sport keeps no score", () => {
        expect(
            toCreateMatchPayload(playedForm({ team_score: "", opponent_score: "", result: "win" }))
        ).toMatchObject({ result: "win", team_score: null, opponent_score: null })
    })

    it("names one team: the club from the career, or what was typed", () => {
        expect(
            toCreateMatchPayload(playedForm({ career_entry: "c1", team_name: "Riverbank" }))
        ).toMatchObject({ career_entry: "c1", team_name: "" })
        expect(toCreateMatchPayload(playedForm({ team_name: " College XI " }))).toMatchObject({
            career_entry: null,
            team_name: "College XI",
        })
    })

    it("sends goal details only for goals that were scored, and said", () => {
        const goals = [
            { method: "header", minute: "12" },
            { method: "", minute: "40" },
            { method: "penalty", minute: "" },
        ]
        const stats = (value: string) => [{ stat_field_id: "stat-goals", value }]
        const sent = (value: string) =>
            toCreateMatchPayload(playedForm({ goals, stats: stats(value) }), {
                goalsFieldId: "stat-goals",
            }).goals
        expect(sent("3")).toEqual([
            { method: "header", minute: 12 },
            { method: "penalty", minute: null },
        ])
        // Taken back down to one goal: the rows past it go too.
        expect(sent("1")).toEqual([{ method: "header", minute: 12 }])
    })

    it("makes a pasted link an https one", () => {
        const url = (video_url: string) => toCreateMatchPayload(playedForm({ video_url })).video_url
        expect(url("youtu.be/x")).toBe("https://youtu.be/x")
        expect(url("http://youtu.be/x")).toBe("https://youtu.be/x")
        expect(url("")).toBe("")
    })

    it("strips a fixture to what a fixture is", () => {
        const payload = toCreateMatchPayload(playedForm({ status: "scheduled", is_captain: true }))
        for (const key of ["team_score", "result", "is_captain", "stats", "goals", "video_url"]) {
            expect(payload, key).not.toHaveProperty(key)
        }
    })
})

describe("photos in a payload", () => {
    it("are left out when they were not touched, and sent whole when they were", () => {
        expect(toUpdateMatchPayload(playedForm())).not.toHaveProperty("photos")
        const photos = [{ url: "https://x/y.webp", public_id: "y" }]
        expect(toUpdateMatchPayload(playedForm(), { photos }).photos).toEqual(photos)
        expect(toUpdateMatchPayload(playedForm(), { photos: [] }).photos).toEqual([])
    })
})

// ── The score ─────────────────────────────────────────────────

describe("the score's rules", () => {
    const check = (overrides: object, context = {}) => {
        const result = makeMatchEntryFormSchema(context).safeParse(playedForm(overrides))
        return result.success ? null : result.error.issues[0].message
    }

    it("needs both sides, unless the sport keeps none", () => {
        expect(check({ team_score: "" })).toBe(SCORE_REQUIRED_MESSAGE)
        expect(check({ opponent_score: "" })).toBe(SCORE_REQUIRED_MESSAGE)
        expect(check({ team_score: "0", opponent_score: "0" })).toBeNull()
        expect(check({ team_score: "", opponent_score: "" }, { scoreRequired: false })).toBeNull()
    })

    it("holds my goals to the team's", () => {
        const stats = [{ stat_field_id: "stat-goals", value: "4" }]
        const context = { goalsFieldId: "stat-goals" }
        expect(check({ stats }, context)).toBe(GOALS_OVER_SCORE_MESSAGE)
        expect(check({ stats, team_score: "4" }, context)).toBeNull()
    })

    describe("goals and assists together", () => {
        const both = { goalsFieldId: "stat-goals", assistsFieldId: "stat-assists" }
        const stats = (goals: string, assists: string) => [
            { stat_field_id: "stat-goals", value: goals },
            { stat_field_id: "stat-assists", value: assists },
        ]
        const issuesOf = (overrides: object, context = {}) => {
            const result = makeMatchEntryFormSchema(context).safeParse(playedForm(overrides))
            return result.success ? [] : result.error.issues
        }

        it("can't be more than the team's score, said on the stats", () => {
            const issues = issuesOf({ stats: stats("2", "2") }, both)
            expect(issues).toHaveLength(1)
            expect(issues[0]).toMatchObject({
                path: ["stats"],
                message: GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE,
            })
            expect(check({ stats: stats("2", "1") }, both)).toBeNull()
        })

        it("lets the goals rule speak first, and alone", () => {
            const issues = issuesOf({ stats: stats("4", "0") }, both)
            expect(issues.map((issue) => issue.message)).toEqual([GOALS_OVER_SCORE_MESSAGE])
        })

        it("means nothing without a score", () => {
            expect(check({ status: "scheduled", team_score: "", opponent_score: "", stats: [] }, both)).toBeNull()
            expect(
                check(
                    { team_score: "", opponent_score: "", stats: stats("4", "4") },
                    { ...both, scoreRequired: false }
                )
            ).toBeNull()
        })

        it("means nothing for a sport without both stats (cricket, or Goals alone)", () => {
            expect(check({ stats: stats("2", "2") }, { goalsFieldId: "stat-goals" })).toBeNull()
            const runs = [{ stat_field_id: "stat-runs", value: "80" }]
            expect(check({ stats: runs, team_score: "", opponent_score: "" }, { scoreRequired: false })).toBeNull()
        })
    })

    it("wants a winner from a shootout, and ignores one when it isn't level", () => {
        const level = { team_score: "1", opponent_score: "1", decided_on_penalties: true }
        expect(check(level)).toMatch(/penalty score for both/)
        expect(check({ ...level, team_penalties: "4", opponent_penalties: "4" })).toMatch(/has a winner/)
        expect(check({ ...level, team_penalties: "4", opponent_penalties: "3" })).toBeNull()
        expect(check({ decided_on_penalties: true })).toBeNull()
    })

    it("stops at 99 and at 30 penalties", () => {
        expect(check({ team_score: "100" })).toMatch(/0 to 99/)
        expect(
            check({ team_score: "1", opponent_score: "1", team_penalties: "31" })
        ).toMatch(/0 to 30/)
    })

    it.each([
        [["3", "1"], false, ["", ""], "win"],
        [["0", "2"], false, ["", ""], "loss"],
        [["1", "1"], false, ["", ""], "draw"],
        [["1", "1"], true, ["4", "3"], "win"],
        [["1", "1"], true, ["3", "4"], "loss"],
        [["1", "1"], true, ["", ""], "draw"],
        [["1", ""], false, ["", ""], null],
    ] as const)("reads %j (pens %s %j) as %s", (score, pens, shootout, result) => {
        expect(
            resultFromScore({
                team_score: score[0],
                opponent_score: score[1],
                decided_on_penalties: pens,
                team_penalties: shootout[0],
                opponent_penalties: shootout[1],
            })
        ).toBe(result)
    })
})

describe("the steppers", () => {
    it("fill the blank other side with 0 on the first tap", () => {
        expect(stepScore("", "", 1, 99)).toEqual(["1", "0"])
        expect(stepScore("", "", -1, 99)).toEqual(["0", "0"])
        expect(stepScore("", "2", 1, 99)).toEqual(["1", "2"])
    })

    it("stay between 0 and the top", () => {
        expect(stepScore("0", "1", -1, 99)).toEqual(["0", "1"])
        expect(stepScore("30", "1", 1, 30)).toEqual(["30", "1"])
    })

    it("take digits only from the keypad", () => {
        expect(sanitizeScore("1a")).toBe("1")
        expect(sanitizeScore("007")).toBe("0")
        expect(sanitizeScore("03")).toBe("3")
        expect(sanitizeScore("-")).toBe("")
    })
})

// ── The form's small rules ────────────────────────────────────

describe("minutesFor", () => {
    it("guesses only for a starter, and only where the length is known", () => {
        expect(minutesFor("started", "eleven")).toBe("90")
        expect(minutesFor("started", "seven")).toBe("40")
        expect(minutesFor("started", "five")).toBe("40")
        expect(minutesFor("started", "other")).toBe("")
        expect(minutesFor("sub", "eleven")).toBe("")
        expect(minutesFor("", "eleven")).toBe("")
    })
})

describe("splitStats", () => {
    const names = (fields: { name: string }[]) => fields.map((field) => field.name)

    it("leads with goals and assists when there is a score, else with the primaries", () => {
        const football = splitStats(FOOTBALL_STATS.results, true)
        expect(names(football.quick)).toEqual(["Goals", "Assists"])
        expect(names(football.more)).toEqual(["Shots on target", "Distance covered"])

        const cricket = splitStats(CRICKET_STATS.results, false)
        expect(names(cricket.quick)).toEqual(["Runs scored"])
        expect(names(cricket.more)).toEqual(["Balls bowled"])
    })
})

describe("statCaps", () => {
    it("has no limit before there is a score", () => {
        expect(statCaps({ teamScore: null, goals: 2, assists: 1, hasBoth: true })).toEqual({})
    })

    it("shares the score between goals and assists", () => {
        // 3–1, two goals already: one assist left, and goals capped by the assists.
        expect(statCaps({ teamScore: 3, goals: 2, assists: 0, hasBoth: true })).toEqual({
            goals: 3,
            assists: 1,
        })
        expect(statCaps({ teamScore: 3, goals: 2, assists: 1, hasBoth: true })).toEqual({
            goals: 2,
            assists: 1,
        })
    })

    it("caps only the goals for a sport without both stats", () => {
        expect(statCaps({ teamScore: 3, goals: 1, assists: 5, hasBoth: false })).toEqual({ goals: 3 })
    })

    it("can drop below the current value when the score was lowered, but never below 0", () => {
        const caps = statCaps({ teamScore: 2, goals: 2, assists: 1, hasBoth: true })
        expect(caps.goals).toBe(1)
        expect(caps.goals).toBeLessThan(2)
        expect(caps.assists).toBe(0)
        expect(statCaps({ teamScore: 0, goals: 3, assists: 3, hasBoth: true })).toEqual({
            goals: 0,
            assists: 0,
        })
    })
})

describe("the teams on offer", () => {
    const stint = (overrides = {}) =>
        ({
            id: "c1",
            organization_name: "Riverbank FC",
            sport: { id: "sport-1" },
            start_date: "2025-01-01",
            end_date: "2025-06-01",
            is_current: false,
            ...overrides,
        }) as never

    it("count a stint's whole last month", () => {
        expect(stintCoversDate(stint(), "2025-06-30")).toBe(true)
        expect(stintCoversDate(stint(), "2025-07-01")).toBe(false)
        expect(stintCoversDate(stint(), "2024-12-31")).toBe(false)
    })

    it("are recent ones first, one chip a name, linked to the club when there is one", () => {
        const recent = [
            { careerEntry: "", name: "College XI" },
            { careerEntry: "", name: "riverbank fc" },
        ]
        expect(
            teamChoices(recent, [stint({ is_current: true })], {
                sportId: "sport-1",
                date: "2026-05-01",
            })
        ).toEqual([
            { careerEntry: "", name: "College XI" },
            { careerEntry: "c1", name: "Riverbank FC" },
        ])
    })

    it("leave out a club from another sport, or from before the match", () => {
        const at = (stints: never[]) =>
            teamChoices([], stints, { sportId: "sport-1", date: "2026-05-01" })
        expect(at([stint()])).toEqual([])
        expect(at([stint({ is_current: true, sport: { id: "sport-2" } })])).toEqual([])
    })
})

describe("sameFormValues", () => {
    it("does not count a stepper taken up and back down, or an empty goal row", () => {
        const form = playedForm()
        expect(
            sameFormValues(
                playedForm({
                    stats: [{ stat_field_id: "stat-goals", value: "" }],
                    goals: [{ method: "", minute: "" }],
                }),
                form
            )
        ).toBe(true)
        expect(sameFormValues(playedForm({ team_score: "4" }), form)).toBe(false)
    })
})

// ── Opening the form on a match ───────────────────────────────

describe("matchEntryToForm", () => {
    it("round-trips a match, and leaves an old one's score blank", () => {
        const form = matchEntryToForm(
            makeEntry({
                team_score: 1,
                opponent_score: 1,
                decided_on_penalties: true,
                team_penalties: 4,
                opponent_penalties: 3,
                goals: [{ method: "header", method_label: "Header", minute: 12 }],
                stats: [logged("Goals", 1)],
            })
        )
        expect(form).toMatchObject({
            team_score: "1",
            opponent_score: "1",
            team_penalties: "4",
            goals: [{ method: "header", minute: "12" }],
            stats: [{ stat_field_id: "stat-goals", value: "1" }],
        })
        expect(matchEntryToForm(makeOldEntry())).toMatchObject({ team_score: "", opponent_score: "" })
    })
})

describe("upcomingMatchToForm", () => {
    it("carries everything a fixture holds, and nothing it cannot", () => {
        expect(
            upcomingMatchToForm(
                makeUpcoming({
                    date: "2026-08-01",
                    kickoff_time: "15:00:00",
                    team_name: "Kochi United",
                    match_format: "seven",
                    venue_type: "home",
                    competition_name: "District League",
                    venue: "Town ground",
                    notes: "Away kit",
                    position: { id: "pos-1", name: "Striker" },
                })
            )
        ).toMatchObject({
            sport: "sport-1",
            status: "scheduled",
            date: "2026-08-01",
            // HH:MM:SS off the wire, HH:MM for <input type="time">.
            kickoff_time: "15:00",
            team_name: "Kochi United",
            opponent_name: "Riverside FC",
            match_type: "league",
            match_format: "seven",
            venue_type: "home",
            competition_name: "District League",
            venue: "Town ground",
            notes: "Away kit",
            position: "pos-1",
            team_score: "",
            result: "na",
            minutes_played: "",
            self_rating: null,
            stats: [],
        })
    })
})
