/**
 * Badges API (backend: /badges/).
 *
 * Uses the shared axios instance, so every call carries the JWT. Responses are
 * unwrapped from the standard envelope (`res.data.data`) and parsed through the
 * feature schemas in ../types.
 *
 * ACTOR MATTERS. Badges belong to a PERSON (a player): the server answers an
 * organization actor with 403 `switch_to_personal` and a coach or scout with
 * `players_only`. So every call is made as the person
 * (`{ actor: { type: "user" } }`), whatever the AccountSwitcher says. The only
 * call about somebody else is `fetchUserBadgesApi(username)`, and that one is
 * still asked as the person who is looking.
 *
 * Reads never earn anything: badges are awarded on the server after a session
 * or a match is saved, and in a nightly catch-up. The one write that can earn
 * one is joining a challenge the player is already past the target of.
 *
 * Writes carry `BADGES_WRITE_TIMEOUT_MS`: the api client has no timeout of its
 * own, so a request the phone lost would otherwise hold a switch for ever.
 *
 * NOTE ON PATHS: none of these end in a slash (see training.api.ts).
 */

import api from "@/core/api/axios"

import {
    badgeSettingsSchema,
    challengeJoinedSchema,
    challengeLeftSchema,
    challengesListSchema,
    challengeViewSchema,
    myBadgesSchema,
    seenSchema,
    userBadgesSchema,
    type BadgeSettings,
    type ChallengeJoined,
    type ChallengeLeft,
    type ChallengesList,
    type ChallengeView,
    type MyBadges,
    type UserBadges,
} from "../types"

const BASE = "/badges"

/** Every badges call is made as the person, never as an org. */
const AS_PERSON = { actor: { type: "user" as const } }

export const BADGES_WRITE_TIMEOUT_MS = 30_000

const WRITE = { ...AS_PERSON, timeout: BADGES_WRITE_TIMEOUT_MS }

export const fetchMyBadgesApi = async (): Promise<MyBadges> => {
    const res = await api.get(`${BASE}/me`, AS_PERSON)
    return myBadgesSchema.parse(res.data.data)
}

/** Stamp the celebrations as shown: every unseen badge, or only `keys`. */
export const markBadgesSeenApi = async (keys?: string[]): Promise<number> => {
    const res = await api.post(`${BASE}/seen`, keys ? { keys } : {}, WRITE)
    return seenSchema.parse(res.data.data).seen
}

export const fetchBadgeSettingsApi = async (): Promise<BadgeSettings> => {
    const res = await api.get(`${BASE}/settings`, AS_PERSON)
    return badgeSettingsSchema.parse(res.data.data)
}

export const updateBadgeSettingsApi = async (patch: BadgeSettings): Promise<BadgeSettings> => {
    const res = await api.patch(`${BASE}/settings`, patch, WRITE)
    return badgeSettingsSchema.parse(res.data.data)
}

/**
 * Somebody's earned badges for their profile. The server answers ONE 404 for
 * "hidden", "not a player", "no such user" and a block: that is null here.
 */
export const fetchUserBadgesApi = async (username: string): Promise<UserBadges | null> => {
    try {
        const res = await api.get(`${BASE}/user/${encodeURIComponent(username)}`, AS_PERSON)
        return userBadgesSchema.parse(res.data.data)
    } catch (error) {
        const status = (error as { response?: { status?: number } })?.response?.status
        if (status === 404) return null
        throw error
    }
}

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

const challengePath = (slug: string) => `${BASE}/challenges/${encodeURIComponent(slug)}`

/** Running, upcoming (within 30 days) and ended-but-joined challenges. */
export const listChallenges = async (): Promise<ChallengesList> => {
    const res = await api.get(`${BASE}/challenges`, AS_PERSON)
    return challengesListSchema.parse(res.data.data)
}

/**
 * One challenge. The server answers ONE 404 for "no such challenge", "not
 * for your sports", "not published" and "ended without you": that is null.
 */
export const getChallenge = async (slug: string): Promise<ChallengeView | null> => {
    try {
        const res = await api.get(challengePath(slug), AS_PERSON)
        return challengeViewSchema.parse(res.data.data)
    } catch (error) {
        const status = (error as { response?: { status?: number } })?.response?.status
        if (status === 404) return null
        throw error
    }
}

/** Join (again is the same entry). `new_badges` when it completed at once. */
export const joinChallenge = async (slug: string): Promise<ChallengeJoined> => {
    const res = await api.post(`${challengePath(slug)}/join`, {}, WRITE)
    return challengeJoinedSchema.parse(res.data.data)
}

/** Leave. A completed challenge can't be left. */
export const leaveChallenge = async (slug: string): Promise<ChallengeLeft> => {
    const res = await api.post(`${challengePath(slug)}/leave`, {}, WRITE)
    return challengeLeftSchema.parse(res.data.data)
}
