/**
 * Training's contract with the backend. What this pins: one broken or missing
 * field never sinks a whole payload (the `.catch` fallbacks and defaults), the
 * exercise defaults fill in 3 sets / 60 s rest, a locked session parses as
 * locked and a full one as a detail, a missing `shown` on a summary reads as
 * true, and the share card keeps its defaults. Programs: every payload
 * parses, a session save without `program` reads it as null. Progress: both
 * reads parse, and junk in one field falls back.
 */

import { describe, expect, it } from "vitest"

import {
    cardSchema,
    catalogSchema,
    exerciseDefaultsSchema,
    exerciseItemSchema,
    exerciseProgressSchema,
    homeSchema,
    isLockedSession,
    programAnswerSchema,
    programDetailSchema,
    programListSchema,
    programSkippedSchema,
    sessionSavedSchema,
    sessionItemSchema,
    sessionReadSchema,
    settingsSchema,
    summarySchema,
    weeklyProgressSchema,
} from "./types"

const minimalCatalog = () => ({
    limits: { routines: { limit: 3, used: 1, ceiling: 200 }, history_days: 30 },
    pro: { library: false, card_designs: false },
})

describe("catalogSchema", () => {
    it("fills every list with its default when the server leaves them out", () => {
        const catalog = catalogSchema.parse(minimalCatalog())
        expect(catalog.sports).toEqual([])
        expect(catalog.categories).toEqual([])
        expect(catalog.measures).toEqual([])
        expect(catalog.levels).toEqual([])
        expect(catalog.session_minutes).toEqual([15, 30, 45, 60, 90])
        expect(catalog.card_designs).toEqual([])
        expect(catalog.limits.routines).toEqual({ limit: 3, used: 1, ceiling: 200 })
        expect(catalog.pro).toEqual({ library: false, card_designs: false })
    })

    it("a broken field falls back instead of sinking the payload", () => {
        const catalog = catalogSchema.parse({
            ...minimalCatalog(),
            sports: "nope",
            levels: [{ key: 1 }],
            session_minutes: ["thirty"],
            limits: { routines: { limit: "x", used: "y", ceiling: null }, history_days: "z" },
            pro: { library: "maybe", card_designs: 0 },
        })
        expect(catalog.sports).toEqual([])
        expect(catalog.levels).toEqual([])
        expect(catalog.session_minutes).toEqual([15, 30, 45, 60, 90])
        expect(catalog.limits).toEqual({ routines: { limit: null, used: 0, ceiling: 200 }, history_days: null })
        expect(catalog.pro).toEqual({ library: true, card_designs: true })
    })

    it("keeps an unknown measure key and fills a measure's optional parts", () => {
        const catalog = catalogSchema.parse({
            ...minimalCatalog(),
            measures: [
                {
                    key: "brand_new_measure",
                    label: "Brand new",
                    fields: [{ key: "reps", label: "Reps", unit: 5, decimals: "x", min: "a", max: null }],
                },
            ],
            sports: [{ id: "football", name: "Football" }],
            categories: [{ key: "ball", name: "Ball mastery", sport_ids: "bad" }],
        })
        const measure = catalog.measures[0]
        expect(measure.key).toBe("brand_new_measure")
        expect(measure.optional_fields).toEqual([])
        expect(measure.targets).toEqual([])
        expect(measure.primary).toBe("")
        expect(measure.pb_metrics).toEqual([])
        expect(measure.fields[0]).toEqual({ key: "reps", label: "Reps", unit: "", decimals: 0, min: null, max: null })
        expect(catalog.sports[0]).toEqual({ id: "football", name: "Football", icon_name: "", is_primary: false })
        expect(catalog.categories[0]).toMatchObject({ key: "ball", icon: "", sport_ids: [] })
    })
})

describe("exercise defaults", () => {
    it("missing sets and rest become 3 sets and 60 s; missing targets are null", () => {
        expect(exerciseDefaultsSchema.parse({})).toEqual({
            sets: 3,
            reps: null,
            seconds: null,
            count: null,
            distance_m: null,
            attempts: null,
            weight_kg: null,
            rest_seconds: 60,
        })
    })

    it("a null or junk value takes the default, a real one is kept", () => {
        const parsed = exerciseDefaultsSchema.parse({ sets: null, rest_seconds: "x", reps: 12, seconds: "bad" })
        expect(parsed.sets).toBe(3)
        expect(parsed.rest_seconds).toBe(60)
        expect(parsed.reps).toBe(12)
        expect(parsed.seconds).toBeNull()
    })

    it("an exercise with broken defaults, pb and media kinds still parses", () => {
        const item = exerciseItemSchema.parse({
            id: "ex-1",
            name: "Toe taps",
            category: { key: "ball" },
            measure: "count_in_time",
            defaults: "garbage",
            pb: { metric: 1 },
        })
        expect(item.defaults).toMatchObject({ sets: 3, rest_seconds: 60, reps: null })
        expect(item.pb).toBeNull()
        expect(item.media_kinds).toEqual([])
        expect(item.slug).toBeNull()
        expect(item.thumb_url).toBeNull()
        expect(item.access).toBe("free")
        expect(item.locked).toBe(false)
        expect(item.per_side).toBe(false)
        expect(item.category).toEqual({ key: "ball", name: "", icon: "" })
    })
})

describe("sessionReadSchema / isLockedSession", () => {
    const detail = {
        id: "s-1",
        name: "Ball work",
        local_date: "2026-12-01",
        started_at: "2026-12-01T12:00:00Z",
        ended_at: "2026-12-01T12:40:00Z",
        exercises: [],
    }

    it("a locked session parses as locked", () => {
        const read = sessionReadSchema.parse({ locked: true, id: "s-1", name: "Old one", local_date: "2025-01-02" })
        expect(isLockedSession(read)).toBe(true)
        expect(read).toEqual({ locked: true, id: "s-1", name: "Old one", local_date: "2025-01-02" })
    })

    it("a full session parses as a detail with its defaults", () => {
        const read = sessionReadSchema.parse(detail)
        expect(isLockedSession(read)).toBe(false)
        if (isLockedSession(read)) throw new Error("expected a detail")
        expect(read.timezone).toBe("Asia/Kolkata")
        expect(read.source).toBe("live")
        expect(read.stats.sets).toBe(0)
        expect(read.stats.highlight).toBeNull()
    })

    it("locked: false is a detail, not a lock", () => {
        const read = sessionReadSchema.parse({ ...detail, locked: false })
        expect(isLockedSession(read)).toBe(false)
    })

    it("broken stats on a session read as empty stats", () => {
        const item = sessionItemSchema.parse({ ...detail, stats: { sets: "many" } })
        expect(item.stats).toMatchObject({ sets: 0, reps: 0, volume_kg: 0, highlight: null })
        const missing = sessionItemSchema.parse(detail)
        expect(missing.stats.exercises).toBe(0)
    })
})

describe("summarySchema", () => {
    it("a missing `shown` is true", () => {
        const summary = summarySchema.parse({ username: "sam" })
        expect(summary.shown).toBe(true)
        expect(summary.is_owner).toBe(false)
        expect(summary.per_week).toBe(0)
        expect(summary.since).toBeNull()
    })

    it("shown: false is kept, junk falls back to true", () => {
        expect(summarySchema.parse({ username: "sam", shown: false }).shown).toBe(false)
        expect(summarySchema.parse({ username: "sam", shown: "no" }).shown).toBe(true)
    })
})

describe("cardSchema", () => {
    it("fills the share card's defaults", () => {
        const card = cardSchema.parse({
            id: "s-1",
            name: "Ball work",
            local_date: "2026-12-01",
            week: {},
            user: {},
            units: {},
            designs: { allowed: ["classic"], all: "x" },
            new_pbs: [{ broken: true }],
        })
        expect(card.week).toEqual({ sessions: 0, goal: 3 })
        expect(card.user).toEqual({ name: "", username: "", photo_url: null })
        expect(card.units).toEqual({ weight: "kg", distance: "metric" })
        expect(card.designs).toEqual({ allowed: ["classic"], all: [] })
        expect(card.new_pbs).toEqual([])
        expect(card.duration_seconds).toBe(0)
        expect(card.stats.highlight).toBeNull()
    })
})

describe("settingsSchema", () => {
    it("an unknown unit falls back to kg / metric", () => {
        const settings = settingsSchema.parse({ units_weight: "stone", units_distance: "furlongs" })
        expect(settings.units_weight).toBe("kg")
        expect(settings.units_distance).toBe("metric")
        expect(settings.reminder_days).toEqual([0, 2, 4])
        expect(settings.timezone).toBe("Asia/Kolkata")
    })
})

// ── Programs ──────────────────────────────────────────────────

const summary = (overrides: Record<string, unknown> = {}) => ({
    id: "e-1",
    program_id: "p-1",
    name: "First touch",
    status: "active",
    done_days: 2,
    total_days: 12,
    progress: 0.1667,
    current_day: { id: "d-3", week: 1, order: 3, title: "Ball work" },
    day_done: null,
    completed: false,
    started_at: "2026-12-01T10:00:00Z",
    completed_at: null,
    ...overrides,
})

const programItem = (overrides: Record<string, unknown> = {}) => ({
    id: "p-1",
    slug: "first-touch",
    name: "First touch",
    summary: "Four weeks of touches.",
    level: "beginner",
    access: "free",
    locked: false,
    sport_ids: ["football"],
    goals: ["ball_control"],
    weeks_count: 4,
    days_count: 12,
    days_per_week: 3,
    estimated_minutes: 25,
    equipment: ["ball"],
    spaces: ["small"],
    thumb_url: null,
    enrollment: null,
    ...overrides,
})

const programDay = (overrides: Record<string, unknown> = {}) => ({
    id: "d-1",
    order: 1,
    title: "Ball work",
    notes: "",
    routine: {
        id: "r-1",
        name: "Ball mastery 1",
        estimated_minutes: 20,
        exercises_count: 5,
        locked: false,
        available: true,
        preview: ["Toe taps"],
    },
    state: "current",
    completed_at: null,
    session_id: null,
    ...overrides,
})

const programDetail = (overrides: Record<string, unknown> = {}) => ({
    ...programItem(),
    description: "Para one.\n\nPara two.",
    weeks: [{ number: 1, title: "Basics", notes: "", days: [programDay()] }],
    ...overrides,
})

const streak = {
    current_weeks: 1,
    longest_weeks: 1,
    total_active_weeks: 1,
    last_active_week: "2026-11-30",
    at_risk: false,
    week: { start: "2026-11-30", days: [], sessions: 1, matches: 0, goal: 3 },
}

describe("program payloads", () => {
    it("a list parses, with and without an enrollment", () => {
        const list = programListSchema.parse({
            results: [programItem(), programItem({ id: "p-2", locked: true, access: "pro", enrollment: summary() })],
        })
        expect(list.results).toHaveLength(2)
        expect(list.results[0].enrollment).toBeNull()
        expect(list.results[1].locked).toBe(true)
        expect(list.results[1].enrollment).toMatchObject({ program_id: "p-1", done_days: 2, total_days: 12 })
        expect(list.results[1].enrollment?.current_day).toEqual({ id: "d-3", week: 1, order: 3, title: "Ball work" })
    })

    it("a broken field in a list row falls back instead of sinking it", () => {
        const list = programListSchema.parse({
            results: [programItem({ estimated_minutes: "soon", equipment: "ball", enrollment: "yes", thumb_url: 3 })],
        })
        expect(list.results[0].estimated_minutes).toBeNull()
        expect(list.results[0].equipment).toEqual([])
        expect(list.results[0].enrollment).toBeNull()
        expect(list.results[0].thumb_url).toBeNull()
    })

    it("a detail parses its weeks and days, filling a day's defaults", () => {
        const detail = programDetailSchema.parse(
            programDetail({
                weeks: [{ number: 1, days: [programDay({ state: 7, routine: { id: "r-9" } })] }],
            })
        )
        const day = detail.weeks[0].days[0]
        expect(detail.weeks[0].title).toBe("")
        expect(day.state).toBe("upcoming")
        expect(day.routine).toEqual({
            id: "r-9",
            name: "",
            estimated_minutes: 0,
            exercises_count: 0,
            locked: false,
            available: true,
            preview: [],
        })
    })

    it("start / leave and skip answers parse", () => {
        expect(programAnswerSchema.parse({ program: programDetail() }).program.weeks).toHaveLength(1)

        const skipped = programSkippedSchema.parse({
            program: programDetail(),
            summary: summary({ day_done: { week: 1, order: 2, title: "Ball work", kind: "skipped" } }),
            new_badges: [{ key: "committed", name: "Committed", tier: "bronze" }],
        })
        expect(skipped.summary.day_done).toEqual({ week: 1, order: 2, title: "Ball work", kind: "skipped" })
        expect(skipped.new_badges[0]).toMatchObject({ key: "committed", tier: "bronze", icon: "mdi:medal" })

        const noBadges = programSkippedSchema.parse({ program: programDetail(), summary: summary() })
        expect(noBadges.new_badges).toEqual([])
    })

    it("the home's program carries its routine; no program is null and no suggestions are []", () => {
        const home = homeSchema.parse({
            onboarded: true,
            streak,
            program: { ...summary(), routine: { id: "r-1", name: "Ball mastery 1", estimated_minutes: 20, exercises_count: 5 } },
            programs_suggested: [programItem()],
        })
        expect(home.program?.routine?.id).toBe("r-1")
        expect(home.programs_suggested).toHaveLength(1)

        const bare = homeSchema.parse({ onboarded: true, streak })
        expect(bare.program).toBeNull()
        expect(bare.programs_suggested).toEqual([])
    })

    it("a session save's program defaults to null (an older server sends none)", () => {
        const session = {
            id: "s-1",
            name: "Ball work",
            local_date: "2026-12-01",
            started_at: "2026-12-01T12:00:00Z",
            ended_at: "2026-12-01T12:40:00Z",
            exercises: [],
        }
        const saved = sessionSavedSchema.parse({ session, streak })
        expect(saved.program).toBeNull()
        expect(saved.new_badges).toEqual([])

        const withProgram = sessionSavedSchema.parse({
            session,
            streak,
            program: summary({ done_days: 3, day_done: { week: 1, order: 3, title: "Ball work", kind: "done" } }),
        })
        expect(withProgram.program).toMatchObject({ done_days: 3, day_done: { kind: "done" } })

        const junk = sessionSavedSchema.parse({ session, streak, program: "done" })
        expect(junk.program).toBeNull()
    })
})

// ── Progress ──────────────────────────────────────────────────

describe("exerciseProgressSchema", () => {
    const progress = () => ({
        metric: { key: "most_in_time", label: "Most in 30s", field: "count", best: "max" },
        metrics: [{ key: "most_in_time", label: "Most in time", field: "count", best: "max" }],
        buckets: [{ bucket: 30, label: "Most in 30s", sessions: 4 }],
        bucket: 30,
        per_side: false,
        series: [{ side: "", points: [{ date: "2026-11-01", value: 31, session_id: "s-1" }] }],
        pb: { value: 48, achieved_on: "2026-11-20", side: "" },
        range: { days_requested: 90, days_shown: 90, limited: false },
    })

    it("parses the server's answer as it is", () => {
        const parsed = exerciseProgressSchema.parse(progress())
        expect(parsed.metric.best).toBe("max")
        expect(parsed.bucket).toBe(30)
        expect(parsed.series[0].points[0]).toEqual({ date: "2026-11-01", value: 31, session_id: "s-1" })
        expect(parsed.pb).toEqual({ value: 48, achieved_on: "2026-11-20", side: "" })
    })

    it("a bucketed metric with nothing logged has a null bucket and pb; junk falls back", () => {
        const parsed = exerciseProgressSchema.parse({
            ...progress(),
            metric: { key: "fastest", label: "Fastest", field: "seconds", best: "lowest" },
            buckets: "none",
            bucket: null,
            pb: null,
            series: [{ side: "middle", points: "none" }],
        })
        expect(parsed.metric.best).toBe("max")
        expect(parsed.buckets).toEqual([])
        expect(parsed.bucket).toBeNull()
        expect(parsed.pb).toBeNull()
        expect(parsed.series[0]).toEqual({ side: "", points: [] })
    })
})

describe("weeklyProgressSchema", () => {
    it("parses the weeks, oldest first, and fills broken numbers with 0", () => {
        const parsed = weeklyProgressSchema.parse({
            weeks: [
                { start: "2026-11-23", sessions: 2, minutes: 45, sets: 12, matches: 1 },
                { start: "2026-11-30", sessions: "x", minutes: null, sets: 0, matches: 0 },
            ],
            totals: { sessions: 2, minutes: 45, active_weeks: 1 },
            range: { weeks_requested: 52, weeks_shown: 13, limited: true },
        })
        expect(parsed.weeks.map((week) => week.start)).toEqual(["2026-11-23", "2026-11-30"])
        expect(parsed.weeks[1]).toMatchObject({ sessions: 0, minutes: 0 })
        expect(parsed.range).toEqual({ weeks_requested: 52, weeks_shown: 13, limited: true })
    })
})
