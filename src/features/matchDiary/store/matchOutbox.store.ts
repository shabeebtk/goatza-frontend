"use client"

/**
 * Matches saved while there was no connection, waiting on this phone
 * (localStorage, "goatza:matches:outbox"). The same shape as training's outbox:
 * the sheet puts a match here when a save got no answer, matchOutboxSync sends
 * it, and MatchSyncRunner decides when.
 *
 * Trying again is always safe. A new match carries its `client_ref`, which the
 * server answers with the entry it already has; an edit is a PATCH of the whole
 * form, the same however often it lands.
 *
 * `form` is kept beside the payload for one reason: a match the server refuses
 * has to be fixable, and only the form can be put back in front of the player.
 *
 * Items carry their owner's user id, and only the signed-in user's are ever
 * sent or shown (one phone, two accounts).
 */

import { z } from "zod"
import { create } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"

import { useAuthStore } from "@/store/auth.store"

import type { CreateMatchPayload, UpdateMatchPayload } from "../services/matches.api"
import type { MatchEntryFormValues } from "../types"

export const MATCH_OUTBOX_KEY = "goatza:matches:outbox"
const VERSION = 1

type OutboxBase = {
    /** The client_ref of a new match, the entry's id for an edit. */
    id: string
    userId: string
    form: MatchEntryFormValues
    status: "pending" | "failed"
    attempts: number
    nextAttemptAt: number
    /** The server's sentence, once it has refused. */
    error: string | null
    createdAt: number
}

export type MatchOutboxItem = OutboxBase &
    (
        | { kind: "create"; payload: CreateMatchPayload }
        | { kind: "update"; payload: UpdateMatchPayload }
    )

export type NewOutboxItem = {
    id: string
    userId: string
    form: MatchEntryFormValues
} & (
    | { kind: "create"; payload: CreateMatchPayload }
    | { kind: "update"; payload: UpdateMatchPayload }
)

const itemSchema = z.object({
    id: z.string().min(1),
    userId: z.string().min(1),
    kind: z.enum(["create", "update"]),
    payload: z.object({ sport: z.string(), date: z.string() }).passthrough(),
    form: z
        .object({ sport: z.string(), date: z.string(), opponent_name: z.string() })
        .passthrough(),
    status: z.enum(["pending", "failed"]),
    attempts: z.number(),
    nextAttemptAt: z.number(),
    error: z.string().nullable(),
    createdAt: z.number(),
})

const itemsFromStorage = (persisted: unknown): MatchOutboxItem[] => {
    const raw = (persisted as { items?: unknown } | undefined)?.items
    if (!Array.isArray(raw)) return []
    return raw.flatMap((entry) => {
        const parsed = itemSchema.safeParse(entry)
        return parsed.success ? [parsed.data as unknown as MatchOutboxItem] : []
    })
}

/** localStorage that never throws: private mode and a full disk keep it in memory. */
const safeStorage: StateStorage = {
    getItem: (name) => {
        try {
            return localStorage.getItem(name)
        } catch {
            return null
        }
    },
    setItem: (name, value) => {
        try {
            localStorage.setItem(name, value)
        } catch {
            // Still in the store, so it is sent if this tab lives to see a signal.
        }
    },
    removeItem: (name) => {
        try {
            localStorage.removeItem(name)
        } catch {
            // Nothing was written.
        }
    },
}

type OutboxState = {
    items: MatchOutboxItem[]
    /** Replaces an item with the same id: the newest version of a match wins. */
    add: (item: NewOutboxItem) => void
    update: (
        id: string,
        patch: Partial<Pick<OutboxBase, "status" | "attempts" | "nextAttemptAt" | "error">>
    ) => void
    remove: (id: string) => void
}

export const useMatchOutboxStore = create<OutboxState>()(
    persist(
        (set) => ({
            items: [],
            add: (item) =>
                set((state) => ({
                    items: [
                        ...state.items.filter((row) => row.id !== item.id),
                        {
                            ...item,
                            status: "pending",
                            attempts: 0,
                            nextAttemptAt: Date.now(),
                            error: null,
                            createdAt: Date.now(),
                        },
                    ],
                })),
            update: (id, patch) =>
                set((state) => ({
                    items: state.items.map((row) => (row.id === id ? { ...row, ...patch } : row)),
                })),
            remove: (id) =>
                set((state) => ({ items: state.items.filter((row) => row.id !== id) })),
        }),
        {
            name: MATCH_OUTBOX_KEY,
            version: VERSION,
            storage: createJSONStorage(() => safeStorage),
            partialize: (state) => ({ items: state.items }),
            merge: (persisted, current) => ({
                ...current,
                items: itemsFromStorage(persisted),
            }),
            migrate: (persisted, version) => ({
                items: version > VERSION ? [] : itemsFromStorage(persisted),
            }),
        }
    )
)

/** The signed-in user's waiting matches, split by whether they can still go. */
export function useMyMatchOutbox(): {
    pending: MatchOutboxItem[]
    failed: MatchOutboxItem[]
} {
    const userId = useAuthStore((s) => s.user?.id ?? null)
    const items = useMatchOutboxStore((s) => s.items)
    const mine = userId ? items.filter((item) => item.userId === userId) : []
    return {
        pending: mine.filter((item) => item.status === "pending"),
        failed: mine.filter((item) => item.status === "failed"),
    }
}
