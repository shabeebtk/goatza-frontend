/**
 * /card/match/<id> and /card/season. A match is personal, so what matters is the
 * owner rule (the caller's bearer is forwarded as the person, and every "no" is
 * one plain 404) and the plan rule (a design or a hidden mark the API does not
 * allow is not drawn, whatever the URL asks). The images are really rendered.
 */

import type { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { resetRateLimit } from "@/features/profile/utils/shareCard/rateLimit"

import { makeMatchCard, makeSeasonCard, PRO_DESIGNS } from "./cardTestData"

const seen = vi.hoisted(() => ({ looks: [] as object[] }))

vi.mock("./MatchCards", async (importOriginal) => {
    const actual = await importOriginal<typeof import("./MatchCards")>()
    return {
        ...actual,
        MatchCard: (props: Parameters<typeof actual.MatchCard>[0]) => {
            seen.looks.push(props.look)
            return actual.MatchCard(props)
        },
        SeasonCard: (props: Parameters<typeof actual.SeasonCard>[0]) => {
            seen.looks.push(props.look)
            return actual.SeasonCard(props)
        },
    }
})

const { GET: getMatch } = await import("@/app/card/match/[matchId]/route")
const { GET: getSeason } = await import("@/app/card/season/route")

const API = "https://api.goatza.test"

let answer: { status: number; body?: unknown } | "throw"
const calls: { url: string; init?: RequestInit }[] = []

const request = (path: string, token: string | null = "abc") =>
    new Request(`https://goatza.com${path}`, {
        headers: {
            "x-forwarded-for": "203.0.113.9",
            ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
    }) as unknown as NextRequest

const match = (query = "", { id = "m1", token = "abc" as string | null } = {}) =>
    getMatch(request(`/card/match/m1${query}`, token), { params: Promise.resolve({ matchId: id }) })
const season = (query = "") => getSeason(request(`/card/season${query}`))

/** Reading the body is what draws it. */
const size = async (response: Response) => {
    const png = Buffer.from(await response.arrayBuffer())
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG")
    return [png.readUInt32BE(16), png.readUInt32BE(20)]
}

beforeEach(() => {
    resetRateLimit()
    seen.looks = []
    calls.length = 0
    answer = { status: 200, body: { data: makeMatchCard() } }
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubEnv("NEXT_PUBLIC_API_URL", API)
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        // The renderer fetches its own wasm too: that is not the API's to answer.
        if (!String(input).startsWith(API)) throw new Error(`Unexpected fetch: ${String(input)}`)
        calls.push({ url: String(input), init })
        if (answer === "throw") throw new TypeError("fetch failed")
        return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status })
    })
})

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

describe("whose card it is", () => {
    it("asks the API as the person, with the caller's own token", async () => {
        await match("", { id: "a/b" })
        expect(calls[0].url).toBe(`${API}/matches/a%2Fb/card`)
        expect(calls[0].init).toMatchObject({
            cache: "no-store",
            headers: { Authorization: "Bearer abc", "X-Actor-Type": "user" },
        })
    })

    it("is a 404 without a token, and never asks", async () => {
        expect((await match("", { token: null })).status).toBe(404)
        expect(calls).toEqual([])
    })

    it.each([401, 403, 404, 500])("turns the API's %i into the same 404", async (status) => {
        answer = { status, body: { message: "secret reason" } }
        const response = await match()
        expect(response.status).toBe(404)
        expect(await response.text()).toBe("Not found")
        expect(response.headers.get("Cache-Control")).toBe("no-store")
    })

    it("is a 404 when the API is down or answers something else", async () => {
        answer = "throw"
        expect((await match()).status).toBe(404)
        answer = { status: 200, body: { data: { nothing: true } } }
        expect((await match()).status).toBe(404)
    })

    it("never logs the token", async () => {
        answer = { status: 500 }
        await match("", { token: "top-secret" })
        expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("top-secret")
    })

    it("is never stored", async () => {
        expect((await match()).headers.get("Cache-Control")).toBe("private, no-store")
    })
})

describe("the match card", () => {
    it("is a post by default, and a story when asked", async () => {
        expect(await size(await match())).toEqual([1080, 1350])
        expect(await size(await match("?format=story"))).toEqual([1080, 1920])
    })

    it("draws Classic with the mark on a plan without the designs", async () => {
        await size(await match("?design=bold&mark=0"))
        expect(seen.looks).toEqual([{ design: "classic", format: "post", mark: true }])
    })

    it.each(["classic", "pitch", "bold", "minimal"])("draws %s without the mark on Pro", async (design) => {
        answer = { status: 200, body: { data: makeMatchCard({ designs: PRO_DESIGNS }) } }
        await size(await match(`?design=${design}&mark=0`))
        expect(seen.looks).toEqual([{ design, format: "post", mark: false }])
    })

    it("draws a shootout, and an old match with nothing but a result", async () => {
        answer = {
            status: 200,
            body: {
                data: makeMatchCard({
                    score_display: "1–1 (4–3 pens)",
                    team_score: 1,
                    opponent_score: 1,
                    decided_on_penalties: true,
                    team_penalties: 4,
                    opponent_penalties: 3,
                }),
            },
        }
        await size(await match("?format=story"))
        answer = {
            status: 200,
            body: {
                data: makeMatchCard({
                    team: "",
                    opponent_name: "",
                    competition_name: "",
                    score_display: null,
                    team_score: null,
                    opponent_score: null,
                    minutes_played: null,
                    self_rating: null,
                    goals: 0,
                    assists: 0,
                    highlights: [],
                }),
            },
        }
        await size(await match())
    })
})

describe("the season card", () => {
    beforeEach(() => {
        answer = { status: 200, body: { data: makeSeasonCard() } }
    })

    it("passes on the season and the sport, and nothing else", async () => {
        await season("?season=2026&sport_id=sport-1&design=classic&format=story")
        expect(calls[0].url).toBe(`${API}/matches/card/season?season=2026&sport_id=sport-1`)
    })

    it("renders both shapes, with and without a best match", async () => {
        expect(await size(await season("?season=2026"))).toEqual([1080, 1350])
        answer = { status: 200, body: { data: makeSeasonCard({ best_match: null }) } }
        expect(await size(await season("?season=2026&format=story"))).toEqual([1080, 1920])
    })
})
