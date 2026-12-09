/**
 * The admin media inbox: the contract with the backend (/admin-mcp/inbox).
 *
 * Staff upload photos and videos here for Claude to use through the admin
 * connector; attaching one to a trial or an exercise copies it into that
 * thing's own folder, and unused items are removed after 7 days.
 *
 * Every payload is parsed here, and nothing the server adds may break it:
 * `z.object` drops unknown keys, and every field that is only for display
 * falls back (`.catch`) instead of throwing. `kind` and `used_for.type` are
 * plain strings for the same reason; `isVideoItem` is the one place a kind is
 * read.
 */

import { z } from "zod"

export const INBOX_STATUSES = ["unused", "used", "all"] as const
export type InboxStatus = (typeof INBOX_STATUSES)[number]

export const INBOX_STATUS_LABELS: Record<InboxStatus, string> = {
    unused: "Unused",
    used: "Used",
    all: "All",
}

/** Cosmetic numbers: anything that isn't a finite number reads as unknown. */
const optionalNumber = z.number().nullable().optional().catch(null).transform((value) => value ?? null)
const optionalString = z.string().nullable().optional().catch(null).transform((value) => value ?? null)

export const inboxUsedForSchema = z.object({
    type: z.string().catch(""),
    id: z.union([z.string(), z.number()]).transform(String).catch(""),
    label: z.string().catch(""),
    url: optionalString,
})
export type InboxUsedFor = z.infer<typeof inboxUsedForSchema>

export const inboxItemSchema = z.object({
    id: z.string(),
    short_id: z.string().catch(""),
    kind: z.string().catch("image"),
    url: z.string(),
    thumbnail_url: optionalString,
    width: optionalNumber,
    height: optionalNumber,
    duration: optionalNumber,
    size_bytes: optionalNumber,
    content_type: z.string().catch(""),
    original_name: z.string().nullable().catch("").transform((value) => value ?? ""),
    note: z.string().nullable().catch("").transform((value) => value ?? ""),
    created_at: optionalString,
    used_at: optionalString,
    used_for: inboxUsedForSchema.nullable().optional().catch(null).transform((value) => value ?? null),
})
export type InboxItem = z.infer<typeof inboxItemSchema>

export const inboxListSchema = z.object({
    items: z.array(inboxItemSchema).catch([]),
})
export type InboxList = z.infer<typeof inboxListSchema>

/**
 * PATCH answers `{item: InboxItemView}`; a bare view is read too, so a server
 * that answers either shape is understood.
 */
export const inboxNoteAnswerSchema = z
    .union([z.object({ item: inboxItemSchema }), inboxItemSchema])
    .transform((value): InboxItem => ("item" in value ? value.item : value))

/** The longest note the server keeps. */
export const NOTE_MAX_LENGTH = 200

export const isVideoItem = (item: Pick<InboxItem, "kind">): boolean => item.kind === "video"

/** An item can be deleted until something has used it. */
export const isUsedItem = (item: Pick<InboxItem, "used_at" | "used_for">): boolean =>
    Boolean(item.used_at || item.used_for)

/** One uploaded file, as POST /admin-mcp/inbox registers it. */
export type InboxRegisterItem = {
    key: string
    thumbnail_key: string
    kind: "image" | "video"
    content_type: string
    size_bytes: number
    width?: number
    height?: number
    duration?: number
    original_name?: string
}
