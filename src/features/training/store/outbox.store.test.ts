// @vitest-environment jsdom
/**
 * The outbox: finished sessions kept on this phone until the server has them.
 * Pins add (one entry per client_id, due now), update / remove / retry, that
 * only the signed-in user's items are ever shown (one phone, two accounts),
 * and that storage drops a bad entry or a newer version's blob instead of
 * loading it.
 */

import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import type { SessionPayload } from "../types"
import { OUTBOX_STORAGE_KEY, useMyOutbox, useOutboxStore } from "./outbox.store"

const NOW = Date.parse("2026-12-06T10:00:00Z")

const payload = (clientId: string, overrides: Partial<SessionPayload> = {}): SessionPayload => ({
  client_id: clientId,
  name: "Morning",
  source: "live",
  started_at: "2026-12-06T09:00:00.000Z",
  ended_at: "2026-12-06T10:00:00.000Z",
  duration_seconds: 3600,
  local_date: "2026-12-06",
  timezone: "Asia/Kolkata",
  exercises: [],
  ...overrides,
})

const items = () => useOutboxStore.getState().items
const signIn = (id: string | null) =>
  useAuthStore.setState({ user: id ? { id, role: "player" } : null, actorType: "user", accessToken: "t" } as never)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  useOutboxStore.setState({ items: [] })
  localStorage.clear()
  signIn("u1")
})

afterEach(() => {
  vi.useRealTimers()
})

describe("outbox store", () => {
  it("adds a pending item, due now, owned by the user", () => {
    useOutboxStore.getState().add("u1", payload("c1"))
    expect(items()).toEqual([
      {
        clientId: "c1",
        userId: "u1",
        payload: payload("c1"),
        status: "pending",
        attempts: 0,
        nextAttemptAt: NOW,
        error: null,
        createdAt: NOW,
      },
    ])
  })

  it("adding the same client_id again replaces it", () => {
    useOutboxStore.getState().add("u1", payload("c1", { name: "First" }))
    useOutboxStore.getState().add("u1", payload("c2"))
    useOutboxStore.getState().add("u1", payload("c1", { name: "Second" }))
    expect(items().map((item) => [item.clientId, item.payload.name])).toEqual([
      ["c2", "Morning"],
      ["c1", "Second"],
    ])
  })

  it("update patches one item; remove takes it out", () => {
    const store = useOutboxStore.getState()
    store.add("u1", payload("c1"))
    store.add("u1", payload("c2"))
    store.update("c1", { attempts: 2, nextAttemptAt: NOW + 60_000 })
    expect(items()[0]).toMatchObject({ attempts: 2, nextAttemptAt: NOW + 60_000 })
    expect(items()[1].attempts).toBe(0)
    store.remove("c1")
    expect(items().map((item) => item.clientId)).toEqual(["c2"])
  })

  it("retry puts a failed item back in the queue, due now", () => {
    const store = useOutboxStore.getState()
    store.add("u1", payload("c1"))
    store.update("c1", { status: "failed", error: "Nope", nextAttemptAt: NOW + 900_000, attempts: 3 })
    vi.setSystemTime(NOW + 5_000)
    store.retry("c1")
    expect(items()[0]).toMatchObject({ status: "pending", error: null, nextAttemptAt: NOW + 5_000, attempts: 3 })
  })

  it("is written under its key", () => {
    useOutboxStore.getState().add("u1", payload("c1"))
    const stored = JSON.parse(localStorage.getItem(OUTBOX_STORAGE_KEY) ?? "{}")
    expect(stored.version).toBe(1)
    expect(stored.state.items[0].clientId).toBe("c1")
  })
})

describe("useMyOutbox", () => {
  it("shows only the signed-in user's items, split by status", () => {
    const store = useOutboxStore.getState()
    store.add("u1", payload("mine-pending"))
    store.add("u1", payload("mine-failed"))
    store.update("mine-failed", { status: "failed", error: "Bad" })
    store.add("u2", payload("theirs"))

    const { result, rerender } = renderHook(() => useMyOutbox())
    expect(result.current.pending.map((item) => item.clientId)).toEqual(["mine-pending"])
    expect(result.current.failed.map((item) => item.clientId)).toEqual(["mine-failed"])

    signIn("u2")
    rerender()
    expect(result.current.pending.map((item) => item.clientId)).toEqual(["theirs"])
    expect(result.current.failed).toEqual([])

    signIn(null)
    rerender()
    expect(result.current).toEqual({ pending: [], failed: [] })
  })
})

describe("storage", () => {
  const good = {
    clientId: "c1",
    userId: "u1",
    payload: payload("c1"),
    status: "pending",
    attempts: 0,
    nextAttemptAt: NOW,
    error: null,
    createdAt: NOW,
  }

  it("keeps the entries that parse and drops the rest", async () => {
    localStorage.setItem(
      OUTBOX_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        state: { items: [good, { ...good, clientId: "" }, { ...good, clientId: "c3", status: "sent" }, "junk"] },
      })
    )
    await useOutboxStore.persist.rehydrate()
    expect(items().map((item) => item.clientId)).toEqual(["c1"])
  })

  it("drops a newer version's blob", async () => {
    useOutboxStore.setState({ items: [good as never] })
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify({ version: 2, state: { items: [good] } }))
    await useOutboxStore.persist.rehydrate()
    expect(items()).toEqual([])
  })

  it("items that aren't a list are nothing", async () => {
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify({ version: 1, state: { items: { c1: good } } }))
    await useOutboxStore.persist.rehydrate()
    expect(items()).toEqual([])
  })
})
