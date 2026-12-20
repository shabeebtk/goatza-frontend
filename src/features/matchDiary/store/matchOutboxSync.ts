/**
 * Sending the waiting matches, one at a time through one module-level lock.
 *
 * What an answer means is training's rule (`classifySendError`), so the app has
 * one idea of "try again later": no answer, 408, 429 and 5xx back off and wait;
 * 401 is left for the auth layer; any other 4xx is a refusal, and the match
 * turns `failed` with the server's sentence for the player to fix.
 */

import type { QueryClient } from "@tanstack/react-query"

import { backoffFor, classifySendError } from "@/features/training/store/outboxSync"
import { useAuthStore } from "@/store/auth.store"

import { invalidateAfterMatchWrite } from "../hooks/useMatchDiary"
import {
    createMatchApi,
    getMatchDiaryErrorMessage,
    updateMatchApi,
} from "../services/matches.api"
import { useMatchOutboxStore, type MatchOutboxItem } from "./matchOutbox.store"

let lock: Promise<unknown> = Promise.resolve()

const withLock = <T>(task: () => Promise<T>): Promise<T> => {
    const run = lock.then(task, task)
    lock = run.catch(() => undefined)
    return run
}

type Outcome = "saved" | "refused" | "auth" | "retry"

async function sendOne(item: MatchOutboxItem): Promise<Outcome> {
    const store = useMatchOutboxStore.getState()
    try {
        if (item.kind === "create") await createMatchApi(item.payload)
        else await updateMatchApi(item.id, item.payload)
        store.remove(item.id)
        return "saved"
    } catch (error) {
        const kind = classifySendError(error)
        const attempts = item.attempts + 1
        if (kind === "refused") {
            store.update(item.id, {
                status: "failed",
                error: getMatchDiaryErrorMessage(error, "Couldn't save this match."),
                attempts,
            })
        } else if (kind === "retry") {
            store.update(item.id, {
                attempts,
                nextAttemptAt: Date.now() + backoffFor(attempts),
            })
        }
        return kind
    }
}

/**
 * Send every due match of the signed-in player. Returns how many were saved.
 * `force` ignores the back-off: the phone just came back online, or the player
 * tapped "Send now". A 401 stops the run; the rest would only get one too.
 */
export const flushMatchOutbox = (
    qc: QueryClient,
    { force = false }: { force?: boolean } = {}
): Promise<number> =>
    withLock(async () => {
        const userId = useAuthStore.getState().user?.id ?? null
        if (!userId) return 0

        const now = Date.now()
        const due = useMatchOutboxStore
            .getState()
            .items.filter(
                (item) =>
                    item.userId === userId &&
                    item.status === "pending" &&
                    (force || item.nextAttemptAt <= now)
            )

        let saved = 0
        for (const item of due) {
            const outcome = await sendOne(item)
            if (outcome === "saved") saved += 1
            if (outcome === "auth") break
        }
        if (saved > 0) invalidateAfterMatchWrite(qc)
        return saved
    })

/** For tests. */
export const resetMatchOutboxSyncForTests = () => {
    lock = Promise.resolve()
}
