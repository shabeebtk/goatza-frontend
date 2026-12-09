/**
 * Badges API. What this pins: every call goes out as the PERSON
 * (`actor: { type: "user" }`) whatever the account switcher says, every write
 * carries the 30 s write timeout (the client has none of its own), paths have
 * no trailing slash, answers are read from `res.data.data` through the
 * schemas, and the profile read's 404 is null while other errors still throw.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

import {
    BADGES_WRITE_TIMEOUT_MS,
    fetchBadgeSettingsApi,
    fetchMyBadgesApi,
    fetchUserBadgesApi,
    markBadgesSeenApi,
    updateBadgeSettingsApi,
} from "./badges.api"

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
