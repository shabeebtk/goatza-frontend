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
 * or a match is saved, and in a nightly catch-up.
 *
 * Writes carry `BADGES_WRITE_TIMEOUT_MS`: the api client has no timeout of its
 * own, so a request the phone lost would otherwise hold a switch for ever.
 *
 * NOTE ON PATHS: none of these end in a slash (see training.api.ts).
 */

import api from "@/core/api/axios"

import {
    badgeSettingsSchema,
    myBadgesSchema,
    seenSchema,
    userBadgesSchema,
    type BadgeSettings,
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
