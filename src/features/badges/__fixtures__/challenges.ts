/**
 * Challenge payloads in the server's exact shape: `challenge_view` and
 * `session_challenge` in the backend's apps/badges/serializers.py (instants
 * from Django's `isoformat()`, days as "YYYY-MM-DD"). Test data only.
 */

import type { ChallengeView, NewBadge, SessionChallenge } from "../types"

export const KICKOFF_BADGE = {
    key: "challenge_january-kickoff",
    name: "January Kickoff",
    icon: "mdi:run-fast",
    tier: "gold",
}

/** Running, 12 days left, not joined. */
export const challengeView = (overrides: Partial<ChallengeView> = {}): ChallengeView => ({
    id: "01940a3c-7a00-7c2e-9d1f-6a0b2c3d4e01",
    slug: "january-kickoff",
    name: "January Kickoff",
    description: "Train 12 times in January.",
    icon: "mdi:run-fast",
    starts_on: "2027-01-01",
    ends_on: "2027-01-31",
    days_left: 12,
    starts_in_days: null,
    target: 12,
    unit: "sessions",
    unit_singular: "session",
    participants: 1250,
    joined: false,
    joined_at: null,
    value: null,
    completed_at: null,
    badge: KICKOFF_BADGE,
    ...overrides,
})

/** Joined on 3 Jan, 6 of 12 done. */
export const joinedView = (overrides: Partial<ChallengeView> = {}): ChallengeView =>
    challengeView({ joined: true, joined_at: "2027-01-03T12:00:00+00:00", value: 6, participants: 1251, ...overrides })

/** Completed on 20 Jan. */
export const completedView = (overrides: Partial<ChallengeView> = {}): ChallengeView =>
    joinedView({ value: 12, completed_at: "2027-01-20T12:00:00+00:00", ...overrides })

/** Starts in 5 days. */
export const upcomingView = (overrides: Partial<ChallengeView> = {}): ChallengeView =>
    challengeView({
        id: "01940a3c-7a00-7c2e-9d1f-6a0b2c3d4e02",
        slug: "february-feet",
        name: "February Feet",
        description: "Juggle on 10 days in February.",
        icon: "mdi:soccer",
        starts_on: "2027-02-01",
        ends_on: "2027-02-28",
        days_left: null,
        starts_in_days: 5,
        target: 10,
        unit: "days",
        unit_singular: "day",
        participants: 0,
        badge: { key: "challenge_february-feet", name: "February Feet", icon: "mdi:soccer", tier: "gold" },
        ...overrides,
    })

/** Ended in December; joined and missed (4 of 8). */
export const pastView = (overrides: Partial<ChallengeView> = {}): ChallengeView =>
    challengeView({
        id: "01940a3c-7a00-7c2e-9d1f-6a0b2c3d4e03",
        slug: "december-dash",
        name: "December Dash",
        description: "",
        icon: "mdi:snowflake",
        starts_on: "2026-12-01",
        ends_on: "2026-12-31",
        days_left: null,
        starts_in_days: null,
        target: 8,
        participants: 40,
        joined: true,
        joined_at: "2026-12-02T12:00:00+00:00",
        value: 4,
        badge: { key: "challenge_december-dash", name: "December Dash", icon: "mdi:snowflake", tier: "gold" },
        ...overrides,
    })

/** One row of a session answer's `challenges`: going, 7 of 12. */
export const sessionChallenge = (overrides: Partial<SessionChallenge> = {}): SessionChallenge => ({
    id: "01940a3c-7a00-7c2e-9d1f-6a0b2c3d4e01",
    slug: "january-kickoff",
    name: "January Kickoff",
    icon: "mdi:run-fast",
    value: 7,
    target: 12,
    unit: "sessions",
    unit_singular: "session",
    ends_on: "2027-01-31",
    completed: false,
    completed_now: false,
    ...overrides,
})

/** The badge a challenge's completion earns, as `new_badges` carries it. */
export const kickoffNewBadge: NewBadge = {
    key: "challenge_january-kickoff",
    name: "January Kickoff",
    description: "Completed January Kickoff",
    icon: "mdi:run-fast",
    area: "challenges",
    tier: "gold",
    threshold: 1,
    unit: "challenge",
    unit_singular: "challenge",
}
