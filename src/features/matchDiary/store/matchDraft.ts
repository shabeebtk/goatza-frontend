/**
 * What the player has typed in the log sheet, kept on this phone while they
 * type, so a locked screen, a reload or a closed tab loses nothing.
 *
 * One draft per thing being written: "new" for a new match, the entry's id for
 * an edit or an "Add result". Reopening that same thing restores it. Saving and
 * discarding clear it.
 *
 * Read through `restoreForm`, never trusted: the form may have changed shape
 * since it was written, and storage is the player's to edit. Every call is in a
 * try: Safari's private mode and a full disk both throw, and a draft is never
 * worth breaking the form for.
 */

import type { MatchPhotoPayload } from "../services/matches.api"
import type { MatchEntryFormValues } from "../types"

const PREFIX = "goatza:matches:draft"
const VERSION = 1
/** A match nobody came back to in two weeks is not being written any more. */
export const DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

export const NEW_MATCH = "new"

export type MatchDraft = {
    /** The new entry's client_ref, so a save tried again is the same match. */
    clientRef: string | null
    values: MatchEntryFormValues
    /** Photos that finished uploading, or null when they weren't touched. */
    photos: MatchPhotoPayload[] | null
}

export const draftKey = (userId: string, target: string): string =>
    `${PREFIX}:${userId}:${target}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * A stored form laid over `base`, field by field: a key that is missing, or of
 * another type than the form now holds, keeps the base's value.
 */
const restoreForm = (stored: unknown, base: MatchEntryFormValues): MatchEntryFormValues => {
    if (!isRecord(stored)) return base
    const restored: Record<string, unknown> = { ...base }

    for (const key of Object.keys(base) as (keyof MatchEntryFormValues)[]) {
        const value = stored[key]
        if (key === "self_rating") {
            if (value === null || typeof value === "number") restored[key] = value
        } else if (key === "stats") {
            if (Array.isArray(value)) {
                restored[key] = value.filter(
                    (row) =>
                        isRecord(row) &&
                        typeof row.stat_field_id === "string" &&
                        typeof row.value === "string"
                )
            }
        } else if (key === "goals") {
            if (Array.isArray(value)) {
                restored[key] = value.filter(
                    (row) =>
                        isRecord(row) &&
                        typeof row.method === "string" &&
                        typeof row.minute === "string"
                )
            }
        } else if (typeof value === typeof base[key]) {
            restored[key] = value
        }
    }
    return restored as MatchEntryFormValues
}

const readPhotos = (stored: unknown): MatchPhotoPayload[] | null => {
    if (!Array.isArray(stored)) return null
    return stored.filter(
        (photo): photo is MatchPhotoPayload =>
            isRecord(photo) &&
            typeof photo.url === "string" &&
            typeof photo.public_id === "string"
    )
}

/** The draft for this target, or null when there is none worth restoring. */
export const readDraft = (
    userId: string,
    target: string,
    base: MatchEntryFormValues
): MatchDraft | null => {
    if (!userId) return null
    try {
        const raw = window.localStorage.getItem(draftKey(userId, target))
        if (!raw) return null
        const stored: unknown = JSON.parse(raw)
        if (
            !isRecord(stored) ||
            stored.v !== VERSION ||
            typeof stored.savedAt !== "number" ||
            Date.now() - stored.savedAt > DRAFT_MAX_AGE_MS
        ) {
            clearDraft(userId, target)
            return null
        }
        return {
            clientRef: typeof stored.clientRef === "string" ? stored.clientRef : null,
            values: restoreForm(stored.values, base),
            photos: readPhotos(stored.photos),
        }
    } catch {
        return null
    }
}

export const writeDraft = (userId: string, target: string, draft: MatchDraft): void => {
    if (!userId) return
    try {
        window.localStorage.setItem(
            draftKey(userId, target),
            JSON.stringify({ v: VERSION, savedAt: Date.now(), ...draft })
        )
    } catch {
        // No room, or no storage at all. The form on screen still has it.
    }
}

export const clearDraft = (userId: string, target: string): void => {
    if (!userId) return
    try {
        window.localStorage.removeItem(draftKey(userId, target))
    } catch {
        // Nothing to do: there was no storage to write it to either.
    }
}
