/**
 * Badges API. What this pins: every call goes out as the PERSON
 * (`actor: { type: "user" }`) whatever the account switcher says, every write
 * carries the 30 s write timeout (the client has none of its own), paths have
 * no trailing slash, answers are read from `res.data.data` through the
 * schemas, and the profile read's 404 is null while other errors still throw.
 * Challenges: the list, one challenge (its one 404 is null), join and leave as
 * writes, and the slug encoded into the path.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

import {
    BADGES_WRITE_TIMEOUT_MS,
    fetchBadgeSettingsApi,
    fetchMyBadgesApi,
    fetchUserBadgesApi,
    getChallenge,
    joinChallenge,
    leaveChallenge,
    listChallenges,
    markBadgesSeenApi,
    updateBadgeSettingsApi,
} from "./badges.api"
import { challengeView, completedView, joinedView, kickoffNewBadge, upcomingView } from "../__fixtures__/challenges"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post, patch: mocks.patch } }))

const AS_PERSON = { actor: { type: "user" } }
const WRITE = { actor: { type: "user" }, timeout: 30_000 }

const ok = (data: unknown) => ({ data: { data } })

beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.patch.mockReset()
})

describe("badges.api", () => {
    it("writes wait 30 s at most", () => {
        expect(BADGES_WRITE_TIMEOUT_MS).toBe(30_000)
    })

    it("reads /badges/me as the person", async () => {
        mocks.get.mockResolvedValue(ok({ show_on_profile: true, earned: 0, total: 0, areas: [], badges: [] }))
        const me = await fetchMyBadgesApi()
        expect(mocks.get).toHaveBeenCalledWith("/badges/me", AS_PERSON)
        expect(me.total).toBe(0)
    })

    it("marks every unseen badge, or only the keys given", async () => {
        mocks.post.mockResolvedValue(ok({ seen: 2 }))
        expect(await markBadgesSeenApi()).toBe(2)
        expect(mocks.post).toHaveBeenLastCalledWith("/badges/seen", {}, WRITE)

        await markBadgesSeenApi(["committed", "hours"])
        expect(mocks.post).toHaveBeenLastCalledWith("/badges/seen", { keys: ["committed", "hours"] }, WRITE)
    })

    it("reads and writes the settings as the person", async () => {
        mocks.get.mockResolvedValue(ok({ show_on_profile: true }))
        mocks.patch.mockResolvedValue(ok({ show_on_profile: false }))

        expect(await fetchBadgeSettingsApi()).toEqual({ show_on_profile: true })
        expect(mocks.get).toHaveBeenCalledWith("/badges/settings", AS_PERSON)

        expect(await updateBadgeSettingsApi({ show_on_profile: false })).toEqual({ show_on_profile: false })
        expect(mocks.patch).toHaveBeenCalledWith("/badges/settings", { show_on_profile: false }, WRITE)
    })

    it("reads somebody's badges by username, still as the person", async () => {
        mocks.get.mockResolvedValue(ok({ username: "aravind10", is_owner: false, shown: true, earned: 0, badges: [] }))
        const user = await fetchUserBadgesApi("aravind10")
        expect(mocks.get).toHaveBeenCalledWith("/badges/user/aravind10", AS_PERSON)
        expect(user?.username).toBe("aravind10")
    })

    it("turns the profile read's one 404 into null", async () => {
        mocks.get.mockRejectedValue({ response: { status: 404, data: {} } })
        expect(await fetchUserBadgesApi("hidden")).toBeNull()
    })

    it("still throws anything else", async () => {
        const boom = { response: { status: 500, data: {} } }
        mocks.get.mockRejectedValue(boom)
        await expect(fetchUserBadgesApi("aravind10")).rejects.toBe(boom)
    })
})

describe("challenges api", () => {
    it("lists challenges as the person", async () => {
        mocks.get.mockResolvedValue(ok({ active: [challengeView()], upcoming: [upcomingView()], past: [] }))
        const list = await listChallenges()
        expect(mocks.get).toHaveBeenCalledWith("/badges/challenges", AS_PERSON)
        expect(list.active[0].slug).toBe("january-kickoff")
        expect(list.upcoming[0].starts_in_days).toBe(5)
    })

    it("reads one challenge by slug, encoded into the path", async () => {
        mocks.get.mockResolvedValue(ok(joinedView()))
        expect((await getChallenge("january-kickoff"))?.value).toBe(6)
        expect(mocks.get).toHaveBeenCalledWith("/badges/challenges/january-kickoff", AS_PERSON)

        await getChallenge("a/b")
        expect(mocks.get).toHaveBeenLastCalledWith("/badges/challenges/a%2Fb", AS_PERSON)
    })

    it("turns the one 404 into null, and still throws anything else", async () => {
        mocks.get.mockRejectedValueOnce({ response: { status: 404, data: {} } })
        expect(await getChallenge("gone")).toBeNull()

        const boom = { response: { status: 500, data: {} } }
        mocks.get.mockRejectedValueOnce(boom)
        await expect(getChallenge("january-kickoff")).rejects.toBe(boom)
    })

    it("joins as a write, answering the challenge and any new badges", async () => {
        mocks.post.mockResolvedValue(ok({ challenge: completedView(), new_badges: [kickoffNewBadge] }))
        const answer = await joinChallenge("january-kickoff")
        expect(mocks.post).toHaveBeenCalledWith("/badges/challenges/january-kickoff/join", {}, WRITE)
        expect(answer.challenge.completed_at).not.toBeNull()
        expect(answer.new_badges.map((badge) => badge.key)).toEqual(["challenge_january-kickoff"])
    })

    it("leaves as a write", async () => {
        mocks.post.mockResolvedValue(ok({ challenge: challengeView() }))
        const answer = await leaveChallenge("january-kickoff")
        expect(mocks.post).toHaveBeenCalledWith("/badges/challenges/january-kickoff/leave", {}, WRITE)
        expect(answer.challenge.joined).toBe(false)
    })
})
