// @vitest-environment jsdom
/**
 * The beacons: an impression after a second at least half on screen, once per
 * mount; batches of 20 every 5 s as the card's actor; a keepalive flush with the
 * auth header on pagehide; failures dropped.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("./services/boosts.api", () => ({ postBoostEventsApi: vi.fn() }))

import { useAuthStore } from "@/store/auth.store"

import {
  BATCH_SIZE,
  FLUSH_MS,
  IMPRESSION_MS,
  __resetBeaconsForTests,
  flushBoostEvents,
  queueBoostEvent,
  watchImpression,
} from "./beacons"
import { postBoostEventsApi } from "./services/boosts.api"
import type { BoostEvent } from "./types"

const post = vi.mocked(postBoostEventsApi)

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void
let observe: Callback
const observed = new Set<Element>()

class FakeObserver {
  constructor(callback: Callback) {
    observe = callback
  }
  observe(element: Element) {
    observed.add(element)
  }
  unobserve(element: Element) {
    observed.delete(element)
  }
  disconnect() {
    observed.clear()
  }
}

const event = (n: number): BoostEvent => ({ boost_id: `b${n}`, surface: "feed", kind: "impression" })
const USER = { type: "user" as const }
const CLUB = { type: "organization" as const, id: "org-1" }

function show(element: Element, ratio: number) {
  observe([{ target: element, isIntersecting: ratio > 0, intersectionRatio: ratio }])
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("IntersectionObserver", FakeObserver)
  post.mockReset()
  post.mockResolvedValue(undefined)
  observed.clear()
})

afterEach(() => {
  __resetBeaconsForTests()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe("an impression", () => {
  it("is half on screen for a whole second, once", () => {
    const card = document.createElement("div")
    const seen = vi.fn()
    watchImpression(card, seen)

    show(card, 0.4)
    vi.advanceTimersByTime(IMPRESSION_MS * 2)
    expect(seen).not.toHaveBeenCalled()

    show(card, 0.6)
    vi.advanceTimersByTime(IMPRESSION_MS - 100)
    show(card, 0.2) // scrolled away before the second was up
    vi.advanceTimersByTime(500)
    expect(seen).not.toHaveBeenCalled()

    show(card, 0.8)
    vi.advanceTimersByTime(IMPRESSION_MS)
    expect(seen).toHaveBeenCalledTimes(1)
    // No longer watched: it counts once per mount.
    expect(observed.has(card)).toBe(false)
    show(card, 1)
    vi.advanceTimersByTime(IMPRESSION_MS)
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it("stops when the card unmounts", () => {
    const card = document.createElement("div")
    const seen = vi.fn()
    const stop = watchImpression(card, seen)
    show(card, 1)
    stop()
    vi.advanceTimersByTime(IMPRESSION_MS)
    expect(seen).not.toHaveBeenCalled()
  })
})

describe("the queue", () => {
  it("goes in batches of 20 every 5 s, per actor", async () => {
    for (let n = 0; n < 25; n++) queueBoostEvent(event(n), USER)
    queueBoostEvent(event(99), CLUB)
    expect(post).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(FLUSH_MS)
    expect(post).toHaveBeenCalledTimes(3)
    expect(post.mock.calls[0][0]).toHaveLength(BATCH_SIZE)
    expect(post.mock.calls[0][1]).toEqual(USER)
    expect(post.mock.calls[1][0]).toHaveLength(5)
    expect(post.mock.calls[2]).toEqual([[event(99)], CLUB])
  })

  it("drops a failure silently, with no retry", async () => {
    post.mockRejectedValue(new Error("offline"))
    queueBoostEvent(event(1), USER)
    await expect(flushBoostEvents()).resolves.toBeUndefined()
    await vi.advanceTimersByTimeAsync(FLUSH_MS * 3)
    expect(post).toHaveBeenCalledTimes(1)
  })
})

describe("on the way out", () => {
  it("flushes on pagehide with a keepalive fetch carrying the auth and actor headers", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test")
    useAuthStore.setState({ accessToken: "token-1" } as never)
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)

    queueBoostEvent(event(1), CLUB)
    window.dispatchEvent(new Event("pagehide"))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://api.example.test/boosts/events")
    expect(init.keepalive).toBe(true)
    expect(init.headers.Authorization).toBe("Bearer token-1")
    expect(init.headers["X-Actor-Type"]).toBe("organization")
    expect(init.headers["X-Actor-Id"]).toBe("org-1")
    expect(JSON.parse(init.body)).toEqual({ events: [event(1)] })
    // Nothing left for the timer to send.
    vi.advanceTimersByTime(FLUSH_MS)
    expect(post).not.toHaveBeenCalled()
  })

  it("a failed keepalive is ignored", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test")
    useAuthStore.setState({ accessToken: "token-1" } as never)
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("gone")))
    queueBoostEvent(event(1), USER)
    expect(() => window.dispatchEvent(new Event("pagehide"))).not.toThrow()
  })
})
