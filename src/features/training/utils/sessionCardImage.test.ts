/**
 * Fetching the share image: the token is made fresh first (an expired one
 * would come back from the route as the same 404 as "not yours"), it goes in
 * the Authorization header, and a non-200 is an error, never a broken blob.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const ensureFreshToken = vi.hoisted(() => vi.fn())
vi.mock("@/core/auth/refreshManager", () => ({ ensureFreshToken }))

import { fetchSessionCardBlob, sessionCardFileName, sessionCardUrl } from "./sessionCardImage"

const fetchMock = vi.fn()

beforeEach(() => {
    ensureFreshToken.mockReset()
    ensureFreshToken.mockResolvedValue("fresh-token")
    fetchMock.mockReset()
    vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("sessionCardImage", () => {
    it("builds the route URL", () => {
        expect(sessionCardUrl("s 1", "bold", "story")).toBe("/card/session/s%201?design=bold&format=story")
    })

    it("names the file by the session's day", () => {
        expect(sessionCardFileName("2026-12-06")).toBe("goatza-session-2026-12-06.png")
    })

    it("fetches with a fresh bearer and no cache", async () => {
        const blob = new Blob(["png"], { type: "image/png" })
        fetchMock.mockResolvedValue(new Response(blob, { status: 200 }))

        const result = await fetchSessionCardBlob("s1", "classic", "post")

        expect(ensureFreshToken).toHaveBeenCalledTimes(1)
        const [url, init] = fetchMock.mock.calls[0]
        expect(url).toBe("/card/session/s1?design=classic&format=post")
        expect(init.headers).toEqual({ Authorization: "Bearer fresh-token" })
        expect(init.cache).toBe("no-store")
        expect(await result.text()).toBe("png")
    })

    it("throws on a non-200", async () => {
        fetchMock.mockResolvedValue(new Response("Not found", { status: 404 }))
        await expect(fetchSessionCardBlob("s1", "classic", "post")).rejects.toThrow(/404/)
    })

    it("passes the abort signal through", async () => {
        fetchMock.mockResolvedValue(new Response("x", { status: 200 }))
        const controller = new AbortController()
        await fetchSessionCardBlob("s1", "pitch", "post", controller.signal)
        expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal)
    })
})
