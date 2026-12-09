/**
 * Sending the outbox. Every send goes through ONE module-level lock, so the
 * runner's flush and the finish step's "send it now" never send the same
 * session twice at once.
 *
 * - 2xx: removed, and the session-save invalidations run.
 * - 4xx other than 401 / 408 / 429 (invalid, players_only…): a refusal.
 *   In the background the item turns `failed` with the server's sentence; from
 *   the finish step it is removed, because the session is still on screen to
 *   be fixed.
 * - 401: left as it is. The auth layer refreshes, the next flush retries.
 * - 408 / 429 / 5xx / no answer: backed off 15 s, 1 min, 5 min, then 15 min.
 */

import type { QueryClient } from "@tanstack/react-query"
import { isAxiosError } from "axios"

import { useAuthStore } from "@/store/auth.store"

import { invalidateAfterProgramWrite, invalidateAfterSessionWrite } from "../hooks/useTraining"
import { saveSessionApi } from "../services/training.api"
import { getTrainingErrorMessage, trainingFieldErrors } from "../trainingErrors"
import type { SessionSaved } from "../types"
import { useOutboxStore, type OutboxItem } from "./outbox.store"

export const BACKOFF_MS = [15_000, 60_000, 5 * 60_000, 15 * 60_000] as const

export const backoffFor = (attempts: number) => BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1]

export type SendOutcome =
    | { kind: "saved"; saved: SessionSaved }
    | { kind: "refused"; message: string; fields: Record<string, string> }
    | { kind: "auth" }
    | { kind: "retry"; message: string }

/** What an error means for the outbox. */
export const classifySendError = (error: unknown): "refused" | "auth" | "retry" => {
    if (!isAxiosError(error) || !error.response) return "retry"
    const status = error.response.status
    if (status === 401) return "auth"
    if (status === 408 || status === 429 || status >= 500) return "retry"
    if (status >= 400) return "refused"
    return "retry"
}

/** Answers saved by a flush, for a "send it now" that queued behind it. */
const savedByClientId = new Map<string, SessionSaved>()

let lock: Promise<unknown> = Promise.resolve()

const withLock = <T>(task: () => Promise<T>): Promise<T> => {
    const run = lock.then(task, task)
    lock = run.catch(() => undefined)
    return run
}

async function sendOne(item: OutboxItem, qc: QueryClient, onRefusal: "fail" | "remove"): Promise<SendOutcome> {
    const store = useOutboxStore.getState()
    try {
        const saved = await saveSessionApi(item.payload)
        savedByClientId.set(item.clientId, saved)
        store.remove(item.clientId)
        invalidateAfterSessionWrite(qc)
        // A program day this session finished: the lists, its page and the home move.
        if (saved.program) invalidateAfterProgramWrite(qc, saved.program.program_id)
        return { kind: "saved", saved }
    } catch (error) {
        const kind = classifySendError(error)
        const message = getTrainingErrorMessage(error, "Couldn't save this session.")
        if (kind === "refused") {
            if (onRefusal === "remove") store.remove(item.clientId)
            else store.update(item.clientId, { status: "failed", error: message, attempts: item.attempts + 1 })
            return { kind: "refused", message, fields: trainingFieldErrors(error) }
        }
        if (kind === "auth") return { kind: "auth" }
        const attempts = item.attempts + 1
        store.update(item.clientId, { attempts, nextAttemptAt: Date.now() + backoffFor(attempts), error: null })
        return { kind: "retry", message }
    }
}

const signedInUserId = () => useAuthStore.getState().user?.id ?? null

/**
 * Send this one now, whatever its back-off: the finish step's Save. Waits for
 * a flush in flight; if that flush already sent it, its answer is returned.
 */
export const sendNow = (clientId: string, qc: QueryClient): Promise<SendOutcome> =>
    withLock(async () => {
        const item = useOutboxStore.getState().items.find((row) => row.clientId === clientId)
        if (!item) {
            const saved = savedByClientId.get(clientId)
            return saved ? { kind: "saved", saved } : { kind: "retry", message: "Couldn't save this session." }
        }
        if (item.userId !== signedInUserId()) return { kind: "auth" }
        return sendOne(item, qc, "remove")
    })

/**
 * Every due pending item of the signed-in user, one at a time. Returns how
 * many were saved. A 401 stops the flush (every other item would get one too).
 */
export const flushOutbox = (qc: QueryClient, options: { force?: boolean } = {}): Promise<number> =>
    withLock(async () => {
        const userId = signedInUserId()
        if (!userId) return 0
        const now = Date.now()
        const due = useOutboxStore
            .getState()
            .items.filter(
                (item) => item.userId === userId && item.status === "pending" && (options.force || item.nextAttemptAt <= now)
            )
        let saved = 0
        for (const item of due) {
            const outcome = await sendOne(item, qc, "fail")
            // A background sync shows nothing about badges: the player isn't
            // looking at this session. `outcome.saved.new_badges` is left alone
            // on purpose; the server's in-app notification and the "New" tag on
            // /badges are how they find out.
            if (outcome.kind === "saved") saved += 1
            if (outcome.kind === "auth") break
        }
        return saved
    })

/** For tests. */
export const resetOutboxSyncForTests = () => {
    lock = Promise.resolve()
    savedByClientId.clear()
}
