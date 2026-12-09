/**
 * Admin media inbox API (backend: /admin-mcp/inbox).
 *
 * Uses the shared axios instance, so every call carries the JWT. Answers are
 * read from the standard envelope (`res.data.data`) through the schemas in
 * ../types.
 *
 * ACTOR MATTERS. The inbox is Goatza's, used by a PERSON on staff: the server
 * answers anyone else — signed out, not staff, staff without the connector
 * permission, or anyone acting as an organization — with the same plain 404.
 * So every call is made as the person (`{ actor: { type: "user" } }`),
 * whatever the account switcher says, and a 404 on the list means "this page
 * does not exist" (`isInboxNotFound`).
 *
 * Writes carry `INBOX_WRITE_TIMEOUT_MS`: the api client has no timeout of its
 * own. No path ends in a slash.
 */

import { isAxiosError } from "axios"

import api from "@/core/api/axios"

import {
    inboxListSchema,
    inboxNoteAnswerSchema,
    type InboxItem,
    type InboxRegisterItem,
    type InboxStatus,
} from "../types"

const BASE = "/admin-mcp/inbox"

/** Every inbox call is made as the person, never as an org. */
const AS_PERSON = { actor: { type: "user" as const } }

export const INBOX_WRITE_TIMEOUT_MS = 30_000

const WRITE = { ...AS_PERSON, timeout: INBOX_WRITE_TIMEOUT_MS }

export const fetchInboxApi = async (status: InboxStatus): Promise<InboxItem[]> => {
    const res = await api.get(BASE, { ...AS_PERSON, params: { status } })
    return inboxListSchema.parse(res.data.data).items
}

/** Record a batch of uploaded files (≤ 10). Idempotent on `key` server-side. */
export const registerInboxItemsApi = async (
    items: InboxRegisterItem[],
    signal?: AbortSignal
): Promise<InboxItem[]> => {
    const res = await api.post(BASE, { items }, { ...WRITE, ...(signal ? { signal } : {}) })
    return inboxListSchema.parse(res.data.data).items
}

export const updateInboxNoteApi = async (id: string, note: string): Promise<InboxItem> => {
    const res = await api.patch(`${BASE}/${encodeURIComponent(id)}`, { note }, WRITE)
    return inboxNoteAnswerSchema.parse(res.data.data)
}

/** Unused items only; a used one answers 400 "Already used." */
export const deleteInboxItemApi = async (id: string): Promise<void> => {
    await api.delete(`${BASE}/${encodeURIComponent(id)}`, WRITE)
}

/** The inbox's one answer to everyone who may not use it. */
export const isInboxNotFound = (err: unknown): boolean =>
    isAxiosError(err) && err.response?.status === 404
