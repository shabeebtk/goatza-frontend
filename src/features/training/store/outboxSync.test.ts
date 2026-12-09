// @vitest-environment jsdom
/**
 * Sending the outbox. Pins what each answer means (saved → gone; a refusal →
 * the server's sentence and field errors; 401 → left alone; 408 / 429 / 5xx /
 * no answer → backed off 15 s, 1 min, 5 min, 15 min), and the ONE lock: the
 * finish step's sendNow and the runner's flush never send at the same time,
 * and a sendNow queued behind a flush that already sent its session gets
 * that answer instead of sending again. A save that trained a program day
 * also refreshes that program's screens.
 */

import type { QueryClient } from "@tanstack/react-query"
import { AxiosError } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { TRAINING_OFFLINE_MESSAGE } from "../trainingErrors"
import type { SessionPayload, SessionSaved } from "../types"
import { useOutboxStore } from "./outbox.store"
import {
  BACKOFF_MS,
  backoffFor,
  classifySendError,
  flushOutbox,
  resetOutboxSyncForTests,
  sendNow,
} from "./outboxSync"

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  invalidate: vi.fn(),
  invalidateProgram: vi.fn(),
}))

vi.mock("../services/training.api", () => ({ saveSessionApi: mocks.save }))
vi.mock("../hooks/useTraining", () => ({
  invalidateAfterSessionWrite: mocks.invalidate,
  invalidateAfterProgramWrite: mocks.invalidateProgram,
}))

const NOW = Date.parse("2026-12-06T10:00:00Z")
const qc = { name: "qc" } as unknown as QueryClient

const payload = (clientId: string): SessionPayload => ({
  client_id: clientId,
  name: "Morning",
  source: "live",
  started_at: "2026-12-06T09:00:00.000Z",
  ended_at: "2026-12-06T10:00:00.000Z",
  duration_seconds: 3600,
  local_date: "2026-12-06",
  timezone: "Asia/Kolkata",
  exercises: [],
})

const saved = (id: string) => ({ session: { id }, new_pbs: [], streak: {} }) as unknown as SessionSaved

const httpError = (status: number, data: unknown = {}) =>
  new AxiosError("Request failed", "ERR_BAD_RESPONSE", undefined, undefined, {
    status,
    statusText: "",
    data,
    headers: {},
    config: {} as never,
  })
const noAnswer = () => new AxiosError("Network Error", "ERR_NETWORK")

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

const items = () => useOutboxStore.getState().items
const item = (clientId: string) => items().find((row) => row.clientId === clientId)
const add = (clientId: string, userId = "u1") => useOutboxStore.getState().add(userId, payload(clientId))
const signIn = (id: string | null) =>
  useAuthStore.setState({ user: id ? { id, role: "player" } : null, actorType: "user", accessToken: "t" } as never)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  mocks.save.mockReset()
  mocks.invalidate.mockReset()
  mocks.invalidateProgram.mockReset()
  resetOutboxSyncForTests()
  useOutboxStore.setState({ items: [] })
  localStorage.clear()
  signIn("u1")
})

afterEach(() => {
  vi.useRealTimers()
})

describe("classifySendError", () => {
  it("reads each answer", () => {
    expect(classifySendError(httpError(400))).toBe("refused")
    expect(classifySendError(httpError(403))).toBe("refused")
    expect(classifySendError(httpError(404))).toBe("refused")
    expect(classifySendError(httpError(401))).toBe("auth")
    expect(classifySendError(httpError(408))).toBe("retry")
    expect(classifySendError(httpError(429))).toBe("retry")
    expect(classifySendError(httpError(500))).toBe("retry")
    expect(classifySendError(httpError(503))).toBe("retry")
    expect(classifySendError(noAnswer())).toBe("retry")
    expect(classifySendError(new Error("boom"))).toBe("retry")
  })
})

describe("backoffFor", () => {
  it("is 15 s, 1 min, 5 min, then 15 min for ever", () => {
    expect(BACKOFF_MS).toEqual([15_000, 60_000, 300_000, 900_000])
    expect(backoffFor(0)).toBe(15_000)
    expect(backoffFor(1)).toBe(15_000)
    expect(backoffFor(2)).toBe(60_000)
    expect(backoffFor(3)).toBe(300_000)
    expect(backoffFor(4)).toBe(900_000)
    expect(backoffFor(12)).toBe(900_000)
  })
})

describe("sendNow", () => {
  it("saved: the item goes, the screens refresh, and the server's answer comes back", async () => {
    add("c1")
    mocks.save.mockResolvedValue(saved("s1"))
    await expect(sendNow("c1", qc)).resolves.toEqual({ kind: "saved", saved: saved("s1") })
    expect(mocks.save).toHaveBeenCalledWith(payload("c1"))
    expect(items()).toEqual([])
    expect(mocks.invalidate).toHaveBeenCalledWith(qc)
    expect(mocks.invalidateProgram).not.toHaveBeenCalled()
  })

  it("saved a program day: that program's screens refresh too", async () => {
    add("c1")
    const answer = { ...saved("s1"), program: { program_id: "p-1" } } as unknown as SessionSaved
    mocks.save.mockResolvedValue(answer)
    await expect(sendNow("c1", qc)).resolves.toEqual({ kind: "saved", saved: answer })
    expect(mocks.invalidate).toHaveBeenCalledWith(qc)
    expect(mocks.invalidateProgram).toHaveBeenCalledWith(qc, "p-1")
  })

  it("refused: the server's sentence and field errors, and the item lets go", async () => {
    add("c1")
    mocks.save.mockRejectedValue(
      httpError(400, {
        message: "Check the highlighted sets.",
        data: {
          code: "invalid",
          errors: { "exercises[0].sets[1].reps": ["At most 1000"], non_field_errors: ["x"], name: "Too long" },
        },
      })
    )
    await expect(sendNow("c1", qc)).resolves.toEqual({
      kind: "refused",
      message: "Check the highlighted sets.",
      fields: { "exercises[0].sets[1].reps": "At most 1000", name: "Too long" },
    })
    expect(items()).toEqual([])
    expect(mocks.invalidate).not.toHaveBeenCalled()
  })

  it("retry: kept, with the attempt counted and the next one backed off", async () => {
    add("c1")
    mocks.save.mockRejectedValue(httpError(503))
    await expect(sendNow("c1", qc)).resolves.toEqual({ kind: "retry", message: "Couldn't save this session." })
    expect(item("c1")).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: NOW + 15_000, error: null })

    mocks.save.mockRejectedValue(noAnswer())
    await expect(sendNow("c1", qc)).resolves.toEqual({ kind: "retry", message: TRAINING_OFFLINE_MESSAGE })
    expect(item("c1")).toMatchObject({ attempts: 2, nextAttemptAt: NOW + 60_000 })
  })

  it("401: left exactly as it was", async () => {
    add("c1")
    const before = item("c1")
    mocks.save.mockRejectedValue(httpError(401))
    await expect(sendNow("c1", qc)).resolves.toEqual({ kind: "auth" })
    expect(item("c1")).toEqual(before)
  })

  it("never sends another user's session", async () => {
    add("c1", "u2")
    await expect(sendNow("c1", qc)).resolves.toEqual({ kind: "auth" })
    expect(mocks.save).not.toHaveBeenCalled()
    expect(item("c1")).toBeTruthy()
  })

  it("an item that isn't there is a retry, unless a flush already saved it", async () => {
    await expect(sendNow("nope", qc)).resolves.toEqual({ kind: "retry", message: "Couldn't save this session." })
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it("a second send waits for the first: never two requests at once", async () => {
    add("c1")
    add("c2")
    const first = deferred<SessionSaved>()
    mocks.save.mockImplementationOnce(() => first.promise).mockResolvedValueOnce(saved("s2"))

    const one = sendNow("c1", qc)
    const two = sendNow("c2", qc)
    await Promise.resolve()
    await Promise.resolve()
    expect(mocks.save).toHaveBeenCalledTimes(1)

    first.resolve(saved("s1"))
    await expect(one).resolves.toEqual({ kind: "saved", saved: saved("s1") })
    await expect(two).resolves.toEqual({ kind: "saved", saved: saved("s2") })
    expect(mocks.save).toHaveBeenCalledTimes(2)
  })

  it("a send queued behind a flush that saved its session gets that answer, without sending again", async () => {
    add("c1")
    const flight = deferred<SessionSaved>()
    mocks.save.mockImplementationOnce(() => flight.promise)

    const flushing = flushOutbox(qc)
    const now = sendNow("c1", qc)
    await Promise.resolve()
    expect(mocks.save).toHaveBeenCalledTimes(1)

    flight.resolve(saved("s1"))
    await expect(flushing).resolves.toBe(1)
    await expect(now).resolves.toEqual({ kind: "saved", saved: saved("s1") })
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })

  it("a failed send doesn't jam the lock", async () => {
    add("c1")
    add("c2")
    mocks.save.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(saved("s2"))
    await sendNow("c1", qc)
    await expect(sendNow("c2", qc)).resolves.toMatchObject({ kind: "saved" })
  })
})

describe("flushOutbox", () => {
  it("sends only this user's due pending items, one at a time, and counts the saved", async () => {
    add("due")
    add("later")
    useOutboxStore.getState().update("later", { nextAttemptAt: NOW + 60_000 })
    add("failed")
    useOutboxStore.getState().update("failed", { status: "failed", error: "Bad" })
    add("theirs", "u2")
    mocks.save.mockImplementation((body: SessionPayload) => Promise.resolve(saved(body.client_id)))

    await expect(flushOutbox(qc)).resolves.toBe(1)
    expect(mocks.save.mock.calls.map(([body]) => body.client_id)).toEqual(["due"])
    expect(items().map((row) => row.clientId)).toEqual(["later", "failed", "theirs"])
  })

  it("force ignores the back-off (never the failed ones)", async () => {
    add("later")
    useOutboxStore.getState().update("later", { nextAttemptAt: NOW + 60_000 })
    add("failed")
    useOutboxStore.getState().update("failed", { status: "failed" })
    mocks.save.mockImplementation((body: SessionPayload) => Promise.resolve(saved(body.client_id)))

    await expect(flushOutbox(qc, { force: true })).resolves.toBe(1)
    expect(mocks.save.mock.calls.map(([body]) => body.client_id)).toEqual(["later"])
  })

  it("a refusal turns the item failed with the sentence, and the flush goes on", async () => {
    add("bad")
    add("good")
    mocks.save
      .mockRejectedValueOnce(httpError(400, { message: "Players only.", data: { code: "players_only" } }))
      .mockResolvedValueOnce(saved("good"))

    await expect(flushOutbox(qc)).resolves.toBe(1)
    expect(items()).toHaveLength(1)
    expect(item("bad")).toMatchObject({ status: "failed", error: "Players only.", attempts: 1 })
  })

  it("a 401 stops the flush", async () => {
    add("a")
    add("b")
    mocks.save.mockRejectedValueOnce(httpError(401))
    await expect(flushOutbox(qc)).resolves.toBe(0)
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(items()).toHaveLength(2)
  })

  it("a retry backs off and the flush goes on", async () => {
    add("a")
    add("b")
    mocks.save.mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(saved("b"))
    await expect(flushOutbox(qc)).resolves.toBe(1)
    expect(item("a")).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: NOW + 15_000 })
  })

  it("does nothing signed out", async () => {
    add("a")
    signIn(null)
    await expect(flushOutbox(qc)).resolves.toBe(0)
    expect(mocks.save).not.toHaveBeenCalled()
  })
})
