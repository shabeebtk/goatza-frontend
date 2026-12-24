/**
 * The session card route.
 *
 * A session is personal, so the rules that matter are the owner rules: the
 * route never reads a session on its own, it forwards the caller's bearer as
 * the person, and every answer that isn't a 200 becomes the same plain 404
 * (so an id this caller may not see is never confirmed). Nothing is cached,
 * not even a refusal. The design is the API's to allow: anything else draws
 * classic. The API is stubbed; its owner rule has its own tests in the backend.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"

import { resetRateLimit } from "@/features/profile/utils/shareCard/rateLimit"

const seen = vi.hoisted(() => ({
    designs: [] as string[],
    formats: [] as string[],
    photos: [] as (string | null | undefined)[],
}))

vi.mock("@/features/training/utils/SessionCard", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/training/utils/SessionCard")>()
    return {
        ...actual,
        default: (props: Parameters<typeof actual.default>[0]) => {
            seen.designs.push(props.design)
            seen.formats.push(props.format)
            seen.photos.push(props.card.user.photo_url)
            return actual.default(props)
        },
    }
})

const { GET } = await import("./route")

const API = "https://api.goatza.test"

/** 1×1 transparent PNG, for the avatar Satori fetches mid-render. */
const PIXEL = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
)

const card = (overrides: Record<string, unknown> = {}) => ({
    id: "s1",
    name: "Ball mastery",
    local_date: "2026-12-06",
    duration_seconds: 2520,
    stats: {
        exercises: 3,
        sets: 9,
        reps: 0,
        touches: 320,
        work_seconds: 600,
        distance_m: 0,
        volume_kg: 0,
        made: 0,
        attempts: 0,
        highlight: { kind: "touches", value: 320 },
    },
    exercises_count: 3,
    sets: 9,
    new_pbs: [{ exercise_name: "Toe taps", metric: "most_count", label: "Most touches", field: "count", value: 120 }],
    streak_weeks: 4,
    week: { sessions: 2, goal: 3 },
    user: { name: "Aravind K", username: "aravind10", photo_url: "https://media.goatza.test/u/a.webp" },
    units: { weight: "kg", distance: "metric" },
    designs: { allowed: ["classic"], all: ["classic", "pitch", "bold", "minimal"] },
    ...overrides,
})

type Answer = { status: number; body?: unknown } | "throw"
let answer: Answer = { status: 200, body: { data: card() } }
const apiCalls: { url: string; init?: RequestInit }[] = []

function request(query = "", { token = "abc", ip = "203.0.113.9" }: { token?: string | null; ip?: string } = {}) {
    const headers: Record<string, string> = { "x-forwarded-for": ip }
    if (token) headers.authorization = `Bearer ${token}`
    return new Request(`https://goatza.com/card/session/s1${query}`, { headers }) as unknown as NextRequest
}

const params = (sessionId = "s1") => ({ params: Promise.resolve({ sessionId }) })

function pngSize(png: Buffer) {
    return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

beforeEach(() => {
    resetRateLimit()
    seen.designs = []
    seen.formats = []
    seen.photos = []
    apiCalls.length = 0
    answer = { status: 200, body: { data: card() } }
    vi.stubEnv("NEXT_PUBLIC_API_URL", `${API}/`)
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.startsWith(API)) {
            apiCalls.push({ url, init })
            if (answer === "throw") throw new TypeError("fetch failed")
            return new Response(JSON.stringify(answer.body ?? {}), {
                status: answer.status,
                headers: { "Content-Type": "application/json" },
            })
        }
        if (url.includes("media.goatza")) return new Response(PIXEL, { headers: { "Content-Type": "image/png" } })
        throw new Error(`Unexpected fetch: ${url}`)
    })
})

afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

describe("the photo", () => {
    it("is fetched first and handed over as a data URL: the renderer can't draw a WebP", async () => {
        const response = await GET(request(), params())
        await response.arrayBuffer()
        expect(seen.photos[0]).toMatch(/^data:image\/png;base64,/)
    })
})

describe("the owner rule", () => {
    it("asks the API as the person, with the caller's own token", async () => {
        await GET(request(), params())

        expect(apiCalls).toHaveLength(1)
        expect(apiCalls[0].url).toBe(`${API}/training/sessions/s1/card`)
        const headers = apiCalls[0].init?.headers as Record<string, string>
        expect(headers.Authorization).toBe("Bearer abc")
        expect(headers["X-Actor-Type"]).toBe("user")
        expect(apiCalls[0].init?.cache).toBe("no-store")
    })

    it("404s without a bearer, and never asks the API", async () => {
        const response = await GET(request("", { token: null }), params())

        expect(response.status).toBe(404)
        expect(apiCalls).toHaveLength(0)
    })

    it.each([
        ["not yours (the API's 404)", 404],
        ["an expired token (401)", 401],
        ["a refusal (403)", 403],
        ["a server error", 500],
    ])("turns %s into the plain 404", async (_label, status) => {
        answer = { status, body: { message: "nope" } }

        const response = await GET(request(), params())

        expect(response.status).toBe(404)
        expect(response.headers.get("Content-Type")).toContain("text/plain")
        expect(response.headers.get("Cache-Control")).toBe("no-store")
    })

    it("404s when the API can't be reached", async () => {
        answer = "throw"
        expect((await GET(request(), params())).status).toBe(404)
    })

    it("404s on a 200 that isn't a card", async () => {
        answer = { status: 200, body: { data: { nothing: true } } }
        expect((await GET(request(), params())).status).toBe(404)
    })

    it("encodes the id it forwards", async () => {
        await GET(request(), params("a/b"))
        expect(apiCalls[0].url).toBe(`${API}/training/sessions/a%2Fb/card`)
    })
})

describe("formats", () => {
    it("draws a post at 1080×1350 by default", async () => {
        const response = await GET(request(), params())
        const png = Buffer.from(await response.arrayBuffer())

        expect(response.status).toBe(200)
        expect(png.subarray(1, 4).toString("latin1")).toBe("PNG")
        expect(pngSize(png)).toEqual({ width: 1080, height: 1350 })
    })

    it("draws a story at 1080×1920", async () => {
        const png = Buffer.from(await (await GET(request("?format=story"), params())).arrayBuffer())
        expect(pngSize(png)).toEqual({ width: 1080, height: 1920 })
    })

    it("treats an unknown format as a post", async () => {
        const png = Buffer.from(await (await GET(request("?format=poster"), params())).arrayBuffer())
        expect(pngSize(png)).toEqual({ width: 1080, height: 1350 })
    })
})

/** The image is drawn as its body is read. */
const drawn = async (response: Response) => {
    await response.arrayBuffer()
    return response
}

describe("designs", () => {
    it("draws classic when the asked design isn't allowed", async () => {
        await drawn(await GET(request("?design=pitch"), params()))
        expect(seen.designs).toEqual(["classic"])
    })

    it("draws classic for a word nobody knows, even if the payload lists it", async () => {
        answer = { status: 200, body: { data: card({ designs: { allowed: ["classic", "neon"], all: [] } }) } }
        await drawn(await GET(request("?design=neon"), params()))
        expect(seen.designs).toEqual(["classic"])
    })

    it.each(["pitch", "bold", "minimal"])("draws %s when the API allows it", async (design) => {
        answer = {
            status: 200,
            body: { data: card({ designs: { allowed: ["classic", "pitch", "bold", "minimal"], all: [] } }) },
        }
        const response = await drawn(await GET(request(`?design=${design}&format=story`), params()))

        expect(response.status).toBe(200)
        expect(seen.designs).toEqual([design])
        expect(seen.formats).toEqual(["story"])
    })

    it("draws a card with no photo, no bests and no streak", async () => {
        answer = {
            status: 200,
            body: {
                data: card({
                    new_pbs: [],
                    streak_weeks: 0,
                    user: { name: "", username: "aravind10", photo_url: null },
                    stats: { exercises: 1, sets: 1, highlight: null },
                }),
            },
        }
        const response = await drawn(await GET(request(), params()))
        expect(response.status).toBe(200)
        expect(seen.designs).toEqual(["classic"])
    })
})

describe("caching and limits", () => {
    it("never lets an image be stored", async () => {
        const response = await GET(request(), params())
        expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    })

    it("answers 429 with Retry-After once a caller renders too fast, and stores nothing", async () => {
        answer = { status: 404 }
        let last: Response | undefined
        for (let i = 0; i < 40; i += 1) {
            last = await GET(request("", { ip: "198.51.100.7" }), params())
            if (last.status === 429) break
        }

        expect(last?.status).toBe(429)
        expect(last?.headers.get("Retry-After")).toBe("60")
        expect(last?.headers.get("Cache-Control")).toBe("no-store")
    })
})
