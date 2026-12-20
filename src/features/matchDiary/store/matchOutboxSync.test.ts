// @vitest-environment jsdom

/**
 * The offline queue. What it promises: a match saved with no signal is sent
 * ONCE when there is one, one the server refuses goes back to the player with
 * the reason, and nobody else's matches are ever touched.
 */

import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { httpError, makeEntry, networkError } from "../testing"
import { emptyMatchEntryForm } from "../types"
import { MATCH_OUTBOX_KEY, useMatchOutboxStore } from "./matchOutbox.store"
import { flushMatchOutbox, resetMatchOutboxSyncForTests } from "./matchOutboxSync"

const api = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }))
vi.mock("../services/matches.api", async (original) => ({
    ...(await original<typeof import("../services/matches.api")>()),
    createMatchApi: api.create,
    updateMatchApi: api.update,
}))

const FORM = emptyMatchEntryForm({ sport: "sport-1", date: "2026-05-09", opponent_name: "Riverside" })
const PAYLOAD = { sport: "sport-1", date: "2026-05-09" }
const store = useMatchOutboxStore
const items = () => store.getState().items

const queue = (id: string, userId = "user-1") =>
    store.getState().add({
        kind: "create",
        id,
        userId,
        form: FORM,
        payload: { ...PAYLOAD, client_ref: id },
    })

let qc: QueryClient

beforeEach(() => {
    localStorage.clear()
    resetMatchOutboxSyncForTests()
    store.setState({ items: [] })
    useAuthStore.setState({ user: { id: "user-1" } as never })
    api.create.mockReset().mockResolvedValue(makeEntry())
    api.update.mockReset().mockResolvedValue(makeEntry())
    qc = new QueryClient()
})
afterEach(() => vi.restoreAllMocks())

describe("sending", () => {
    it("sends each match once, oldest first, and forgets it", async () => {
        queue("a")
        queue("b")
        expect(await flushMatchOutbox(qc, { force: true })).toBe(2)
        expect(api.create.mock.calls.map(([payload]) => payload.client_ref)).toEqual(["a", "b"])
        expect(items()).toEqual([])
    })

    it("does not send a match twice when two things ask at the same moment", async () => {
        queue("a")
        const [first, second] = await Promise.all([
            flushMatchOutbox(qc, { force: true }),
            flushMatchOutbox(qc, { force: true }),
        ])
        expect(first + second).toBe(1)
        expect(api.create).toHaveBeenCalledTimes(1)
    })

    it("sends an edit as a PATCH on the match's own id", async () => {
        store.getState().add({
            kind: "update",
            id: "match-1",
            userId: "user-1",
            form: FORM,
            payload: { ...PAYLOAD, status: "played" },
        })
        await flushMatchOutbox(qc, { force: true })
        expect(api.update).toHaveBeenCalledWith("match-1", { ...PAYLOAD, status: "played" })
        expect(api.create).not.toHaveBeenCalled()
    })

    it("refetches the diary only when something landed", async () => {
        const invalidate = vi.spyOn(qc, "invalidateQueries")
        await flushMatchOutbox(qc, { force: true })
        expect(invalidate).not.toHaveBeenCalled()
        queue("a")
        await flushMatchOutbox(qc, { force: true })
        expect(invalidate).toHaveBeenCalled()
    })

    it("leaves another account's matches alone, and sends nothing signed out", async () => {
        queue("theirs", "user-2")
        expect(await flushMatchOutbox(qc, { force: true })).toBe(0)
        useAuthStore.setState({ user: null })
        queue("mine")
        expect(await flushMatchOutbox(qc, { force: true })).toBe(0)
        expect(api.create).not.toHaveBeenCalled()
        expect(items()).toHaveLength(2)
    })
})

describe("when it doesn't go", () => {
    it("waits longer after each try with no answer, and 'now' doesn't wait", async () => {
        api.create.mockRejectedValue(networkError())
        queue("a")
        await flushMatchOutbox(qc, { force: true })
        expect(items()[0]).toMatchObject({ status: "pending", attempts: 1 })
        expect(items()[0].nextAttemptAt).toBeGreaterThan(Date.now())

        await flushMatchOutbox(qc)
        expect(api.create).toHaveBeenCalledTimes(1)
        await flushMatchOutbox(qc, { force: true })
        expect(api.create).toHaveBeenCalledTimes(2)
    })

    it.each([408, 429, 500, 503])("keeps a match through a %i", async (status) => {
        api.create.mockRejectedValue(httpError(status))
        queue("a")
        await flushMatchOutbox(qc, { force: true })
        expect(items()[0].status).toBe("pending")
    })

    it("hands a refused one back with the server's reason, and sends the rest", async () => {
        api.create.mockRejectedValueOnce(httpError(400, { message: "That date is too old." }))
        queue("a")
        queue("b")
        expect(await flushMatchOutbox(qc, { force: true })).toBe(1)
        expect(items()).toHaveLength(1)
        expect(items()[0]).toMatchObject({
            id: "a",
            status: "failed",
            error: "That date is too old.",
            form: FORM,
        })
        // Not again until the player has fixed it.
        await flushMatchOutbox(qc, { force: true })
        expect(api.create).toHaveBeenCalledTimes(2)
    })

    it("stops at an expired login, and keeps everything", async () => {
        api.create.mockRejectedValue(httpError(401))
        queue("a")
        queue("b")
        await flushMatchOutbox(qc, { force: true })
        expect(api.create).toHaveBeenCalledTimes(1)
        expect(items().map((item) => item.status)).toEqual(["pending", "pending"])
    })
})

describe("what is kept on the phone", () => {
    it("survives a reload, and drops only rows it can't read", async () => {
        queue("a")
        const stored = JSON.parse(localStorage.getItem(MATCH_OUTBOX_KEY) ?? "{}")
        stored.state.items.push({ id: "broken" })
        store.setState({ items: [] })
        localStorage.setItem(MATCH_OUTBOX_KEY, JSON.stringify(stored))
        await store.persist.rehydrate()
        expect(items().map((item) => item.id)).toEqual(["a"])
    })

    it("holds one version of a match: the newest", () => {
        queue("a")
        store.getState().update("a", { status: "failed", error: "No" })
        queue("a")
        expect(items()).toHaveLength(1)
        expect(items()[0]).toMatchObject({ status: "pending", error: null, attempts: 0 })
    })
})
