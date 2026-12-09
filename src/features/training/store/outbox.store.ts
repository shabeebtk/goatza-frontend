"use client"

/**
 * Finished sessions waiting for the server, kept on this phone
 * (localStorage, "goatza:training:outbox"). A session is put here BEFORE it is
 * sent, so a lost answer, a locked screen or a closed tab can't lose it. Its
 * `client_id` makes every resend the same session: the server answers 200 for
 * one it already has. outboxSync.ts sends them; TrainingSyncRunner decides
 * when.
 *
 * Items carry their owner's user id and only the signed-in user's are ever
 * sent or shown (one phone, two accounts).
 */

import { z } from "zod"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

import { useAuthStore } from "@/store/auth.store"

import type { SessionPayload } from "../types"

export const OUTBOX_STORAGE_KEY = "goatza:training:outbox"
const VERSION = 1

export type OutboxItem = {
    clientId: string
    userId: string
    payload: SessionPayload
    status: "pending" | "failed"
    attempts: number
    nextAttemptAt: number
    error: string | null
    createdAt: number
}

const itemSchema = z.object({
    clientId: z.string().min(1),
    userId: z.string().min(1),
    payload: z
        .object({
            client_id: z.string(),
            name: z.string(),
            local_date: z.string(),
            exercises: z.array(z.unknown()),
        })
        .passthrough(),
    status: z.enum(["pending", "failed"]),
    attempts: z.number(),
    nextAttemptAt: z.number(),
    error: z.string().nullable(),
    createdAt: z.number(),
})

const itemsFromStorage = (persisted: unknown): OutboxItem[] => {
    const raw = (persisted as { items?: unknown } | undefined)?.items
    if (!Array.isArray(raw)) return []
    return raw.flatMap((entry) => {
        const parsed = itemSchema.safeParse(entry)
        return parsed.success ? [parsed.data as unknown as OutboxItem] : []
    })
}

type OutboxState = {
    items: OutboxItem[]
    add: (userId: string, payload: SessionPayload) => void
    update: (clientId: string, patch: Partial<Omit<OutboxItem, "clientId" | "userId">>) => void
    remove: (clientId: string) => void
    /** A failed item back in the queue, due now. */
    retry: (clientId: string) => void
}

export const useOutboxStore = create<OutboxState>()(
    persist(
        (set) => ({
            items: [],
            add: (userId, payload) =>
                set((state) => ({
                    items: [
                        ...state.items.filter((item) => item.clientId !== payload.client_id),
                        {
                            clientId: payload.client_id,
                            userId,
                            payload,
                            status: "pending",
                            attempts: 0,
                            nextAttemptAt: Date.now(),
                            error: null,
                            createdAt: Date.now(),
                        },
                    ],
                })),
            update: (clientId, patch) =>
                set((state) => ({
                    items: state.items.map((item) => (item.clientId === clientId ? { ...item, ...patch } : item)),
                })),
            remove: (clientId) => set((state) => ({ items: state.items.filter((item) => item.clientId !== clientId) })),
            retry: (clientId) =>
                set((state) => ({
                    items: state.items.map((item) =>
                        item.clientId === clientId
                            ? { ...item, status: "pending", error: null, nextAttemptAt: Date.now() }
                            : item
                    ),
                })),
        }),
        {
            name: OUTBOX_STORAGE_KEY,
            version: VERSION,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({ items: state.items }),
            merge: (persisted, current) => ({ ...current, items: itemsFromStorage(persisted) }),
            migrate: (persisted, version) => ({ items: version > VERSION ? [] : itemsFromStorage(persisted) }),
        }
    )
)

/** The signed-in user's items, split by status. */
export function useMyOutbox(): { pending: OutboxItem[]; failed: OutboxItem[] } {
    const userId = useAuthStore((s) => s.user?.id ?? null)
    const items = useOutboxStore((s) => s.items)
    const mine = userId ? items.filter((item) => item.userId === userId) : []
    return {
        pending: mine.filter((item) => item.status === "pending"),
        failed: mine.filter((item) => item.status === "failed"),
    }
}
