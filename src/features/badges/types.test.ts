/**
 * The badge contract. What this pins: every payload the server sends parses;
 * a tier is a plain string, so one the server adds later (here "platinum")
 * never breaks parsing and simply has no colour; and the training session
 * answers carry `new_badges`, defaulting to [] when an older server leaves it
 * out or sends something broken. Challenges: a ChallengeView parses with its
 * days kept as "YYYY-MM-DD" strings, an unknown extra field never breaks it,
 * broken optional parts fall back; the list, join and leave answers; and the
 * session answers' `challenges` and the home's `challenge` never fail theirs.
 */

import { describe, expect, it } from "vitest"

import { homeSchema, sessionPatchedSchema, sessionSavedSchema } from "@/features/training/types"

import {
    asTier,
    badgeSettingsSchema,
    badgeViewSchema,
    challengeJoinedSchema,
    challengeLeftSchema,
    challengesListSchema,
    challengeViewSchema,
    myBadgesSchema,
    newBadgeSchema,
    seenSchema,
    sessionChallengeSchema,
    tierLabel,
    userBadgesSchema,
} from "./types"
import { challengeView, completedView, joinedView, kickoffNewBadge, sessionChallenge, upcomingView } from "./__fixtures__/challenges"

const view = {
    key: "committed",
    name: "Committed",
    description: "Train often.",
    icon: "mdi:calendar-check",
    area: "training",
    unit: "sessions",
    unit_singular: "session",
    tiers: [
        { tier: "bronze", threshold: 10, earned_at: "2026-11-01T10:00:00Z" },
        { tier: "silver", threshold: 50, earned_at: null },
        { tier: "gold", threshold: 200, earned_at: null },
    ],
    tier: "bronze",
    earned_at: "2026-11-01T10:00:00Z",
    value: 42,
    next: { tier: "silver", threshold: 50 },
    progress: 0.84,
    new: true,
}

const newBadge = {
    key: "committed",
    name: "Committed",
    description: "Train often.",
    icon: "mdi:calendar-check",
    area: "training",
    tier: "silver",
    threshold: 50,
    unit: "sessions",
    unit_singular: "session",
}

const sessionDetail = {
    id: "s-1",
    name: "Leg day",
    local_date: "2026-12-06",
    started_at: "2026-12-06T10:00:00Z",
    ended_at: "2026-12-06T10:45:00Z",
    duration_seconds: 2700,
    exercises: [],
}
const streak = { current_weeks: 2, week: { start: "2026-11-30", days: [] } }

describe("the badge payloads", () => {
    it("GET /badges/me parses, views and areas", () => {
        const me = myBadgesSchema.parse({
            show_on_profile: false,
            earned: 1,
            total: 8,
            areas: [{ key: "training", label: "Training" }],
            badges: [view],
        })
        expect(me.show_on_profile).toBe(false)
        expect(me.badges[0].next).toEqual({ tier: "silver", threshold: 50 })
        expect(me.badges[0].tiers[1].earned_at).toBeNull()
    })

    it("a tier the client doesn't know parses, and draws no colour", () => {
        const parsed = badgeViewSchema.parse({ ...view, tier: "platinum", next: null, progress: 1 })
        expect(parsed.tier).toBe("platinum")
        expect(asTier(parsed.tier)).toBeNull()
        expect(tierLabel(parsed.tier)).toBe("Platinum")
        expect(newBadgeSchema.parse({ ...newBadge, tier: "platinum" }).tier).toBe("platinum")
    })

    it("an unearned badge has no tier and no date", () => {
        const parsed = badgeViewSchema.parse({ ...view, tier: null, earned_at: null, new: false })
        expect(parsed.tier).toBeNull()
        expect(parsed.earned_at).toBeNull()
    })

    it("the profile read, the settings and the seen answer parse", () => {
        const user = userBadgesSchema.parse({
            username: "aravind10",
            is_owner: false,
            shown: true,
            earned: 1,
            badges: [{ key: "committed", name: "Committed", description: "", icon: "mdi:x", area: "training", tier: "gold", earned_at: "2026-11-01T10:00:00Z" }],
        })
        expect(user.badges[0].tier).toBe("gold")
        expect(badgeSettingsSchema.parse({ show_on_profile: true })).toEqual({ show_on_profile: true })
        expect(seenSchema.parse({ seen: 3 }).seen).toBe(3)
    })
})

describe("the session answers carry new_badges", () => {
    it("a save reads them", () => {
        const saved = sessionSavedSchema.parse({ session: sessionDetail, new_pbs: [], streak, new_badges: [newBadge] })
        expect(saved.new_badges).toHaveLength(1)
        expect(saved.new_badges[0].tier).toBe("silver")
    })

    it("a save without them (an older server) defaults to []", () => {
        expect(sessionSavedSchema.parse({ session: sessionDetail, new_pbs: [], streak }).new_badges).toEqual([])
    })

    it("a broken list never fails the save", () => {
        expect(sessionSavedSchema.parse({ session: sessionDetail, new_pbs: [], streak, new_badges: "nope" }).new_badges).toEqual([])
    })

    it("an edit reads them, and defaults to []", () => {
        expect(sessionPatchedSchema.parse({ session: sessionDetail, streak, new_badges: [newBadge] }).new_badges).toHaveLength(1)
        expect(sessionPatchedSchema.parse({ session: sessionDetail, streak }).new_badges).toEqual([])
    })
})

describe("challenges", () => {
    it("a ChallengeView parses, its days kept as the server's strings", () => {
        const parsed = challengeViewSchema.parse(joinedView())
        expect(parsed.starts_on).toBe("2027-01-01")
        expect(parsed.ends_on).toBe("2027-01-31")
        expect(parsed.days_left).toBe(12)
        expect(parsed.value).toBe(6)
        expect(parsed.badge?.key).toBe("challenge_january-kickoff")
    })

    it("an unknown extra field never breaks parsing", () => {
        const parsed = challengeViewSchema.parse({ ...challengeView(), sponsor: "Acme", rules: { strict: true } })
        expect(parsed.name).toBe("January Kickoff")
        expect(parsed).not.toHaveProperty("sponsor")
    })

    it("broken optional parts fall back instead of failing", () => {
        const parsed = challengeViewSchema.parse({
            ...challengeView(),
            description: null,
            participants: "many",
            days_left: "soon",
            badge: { broken: true },
            value: "six",
        })
        expect(parsed.description).toBe("")
        expect(parsed.participants).toBe(0)
        expect(parsed.days_left).toBeNull()
        expect(parsed.badge).toBeNull()
        expect(parsed.value).toBeNull()
    })

    it("the list: active, upcoming, past, each [] when missing", () => {
        const list = challengesListSchema.parse({ active: [challengeView()], upcoming: [upcomingView()] })
        expect(list.active).toHaveLength(1)
        expect(list.upcoming[0].starts_in_days).toBe(5)
        expect(list.past).toEqual([])
    })

    it("join answers the challenge and new_badges; leave the challenge", () => {
        const joined = challengeJoinedSchema.parse({ challenge: completedView(), new_badges: [kickoffNewBadge] })
        expect(joined.challenge.completed_at).toBe("2027-01-20T12:00:00+00:00")
        expect(joined.new_badges[0].area).toBe("challenges")
        expect(challengeJoinedSchema.parse({ challenge: joinedView() }).new_badges).toEqual([])
        expect(challengeLeftSchema.parse({ challenge: challengeView() }).challenge.joined).toBe(false)
    })

    it("a session row parses", () => {
        const row = sessionChallengeSchema.parse(sessionChallenge({ completed: true, completed_now: true, value: 12 }))
        expect(row.completed_now).toBe(true)
        expect(row.ends_on).toBe("2027-01-31")
    })

    it("the session answers carry challenges, [] when missing or broken", () => {
        const saved = sessionSavedSchema.parse({ session: sessionDetail, new_pbs: [], streak, challenges: [sessionChallenge()] })
        expect(saved.challenges).toHaveLength(1)
        expect(sessionSavedSchema.parse({ session: sessionDetail, new_pbs: [], streak }).challenges).toEqual([])
        expect(sessionSavedSchema.parse({ session: sessionDetail, new_pbs: [], streak, challenges: "nope" }).challenges).toEqual([])

        expect(sessionPatchedSchema.parse({ session: sessionDetail, streak, challenges: [sessionChallenge()] }).challenges).toHaveLength(1)
        expect(sessionPatchedSchema.parse({ session: sessionDetail, streak }).challenges).toEqual([])
    })

    it("the training home carries challenge, null when missing or broken", () => {
        expect(homeSchema.parse({ onboarded: true, streak, challenge: joinedView() }).challenge?.slug).toBe("january-kickoff")
        expect(homeSchema.parse({ onboarded: true, streak }).challenge).toBeNull()
        expect(homeSchema.parse({ onboarded: true, streak, challenge: null }).challenge).toBeNull()
        expect(homeSchema.parse({ onboarded: true, streak, challenge: { slug: 3 } }).challenge).toBeNull()
    })
})
