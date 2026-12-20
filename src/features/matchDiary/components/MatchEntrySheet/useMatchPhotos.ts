"use client"

/**
 * The match's photos, uploading while the player keeps typing.
 *
 * The rule this hook holds: AN UPLOAD NEVER BLOCKS THE FORM AND NEVER COSTS THE
 * PLAYER THEIR MATCH. Picking starts the uploads and shows local previews;
 * `settle()` is what save calls, and it waits for the ones still running and
 * leaves out the ones that failed.
 *
 * One at a time, in the order they were picked: a phone on mobile data finishes
 * four photos sooner in a row than it does four at once, and each compression
 * wants the memory to itself.
 *
 * A write REPLACES the entry's whole set, so `settle()` answers with the full
 * list, the ones that were already there included, and says whether it differs
 * from what is saved. When it doesn't, the save leaves photos out altogether.
 */

import { useCallback, useEffect, useRef, useState } from "react"

import { uploadMatchPhoto, validateMatchPhoto } from "../../services/matchPhoto.service"
import type { MatchPhotoPayload } from "../../services/matches.api"

export type MatchPhotoItem = {
    key: string
    /** A local object URL until the upload lands, then the hosted one. */
    previewUrl: string
    status: "uploading" | "ready" | "failed"
    /** Set once it is in storage. */
    photo: MatchPhotoPayload | null
    error: string | null
}

export type SettledPhotos = {
    photos: MatchPhotoPayload[]
    /** How many were picked and did not make it. */
    failed: number
    /** Differs from what the entry has saved. */
    changed: boolean
}

const readyItem = (photo: MatchPhotoPayload): MatchPhotoItem => ({
    key: photo.public_id || photo.url,
    previewUrl: photo.url,
    status: "ready",
    photo,
    error: null,
})

const readyPhotos = (items: MatchPhotoItem[]): MatchPhotoPayload[] =>
    items.flatMap((item) => (item.photo ? [item.photo] : []))

const samePhotos = (a: MatchPhotoPayload[], b: MatchPhotoPayload[]) =>
    a.length === b.length && a.every((photo, index) => photo.url === b[index].url)

let nextKey = 0

export const useMatchPhotos = ({
    saved,
    clean,
    start,
    limit,
}: {
    /** What the entry has on the server. */
    saved: MatchPhotoPayload[]
    /** What counts as "nothing changed": `saved`, or a queued match's own list. */
    clean: MatchPhotoPayload[]
    /** What to open with: `clean`, or the list a restored draft had. */
    start: MatchPhotoPayload[]
    /** The plan's number for one match. */
    limit: number
}) => {
    const [items, setItems] = useState<MatchPhotoItem[]>(() => start.map(readyItem))
    const [error, setError] = useState<string | null>(null)

    /** The truth for `settle()`, which runs after awaits: state would be stale. */
    const itemsRef = useRef<MatchPhotoItem[]>(items)
    const filesRef = useRef(new Map<string, File>())
    const abortsRef = useRef(new Map<string, AbortController>())
    const objectUrlsRef = useRef(new Map<string, string>())
    const chainRef = useRef<Promise<void>>(Promise.resolve())

    const commit = useCallback((next: MatchPhotoItem[]) => {
        itemsRef.current = next
        setItems(next)
    }, [])

    const releasePreview = useCallback((key: string) => {
        const url = objectUrlsRef.current.get(key)
        if (url) URL.revokeObjectURL(url)
        objectUrlsRef.current.delete(key)
    }, [])

    useEffect(() => {
        const aborts = abortsRef.current
        const urls = objectUrlsRef.current
        return () => {
            aborts.forEach((controller) => controller.abort())
            aborts.clear()
            urls.forEach((url) => URL.revokeObjectURL(url))
            urls.clear()
        }
    }, [])

    const patch = useCallback(
        (key: string, change: Partial<MatchPhotoItem>) =>
            commit(
                itemsRef.current.map((item) => (item.key === key ? { ...item, ...change } : item))
            ),
        [commit]
    )

    const queueUpload = useCallback(
        (key: string) => {
            const controller = new AbortController()
            abortsRef.current.set(key, controller)

            chainRef.current = chainRef.current.then(async () => {
                const file = filesRef.current.get(key)
                // Removed while it waited its turn.
                if (!file || controller.signal.aborted) return
                try {
                    const uploaded = await uploadMatchPhoto(file, controller.signal)
                    if (controller.signal.aborted) return
                    patch(key, {
                        status: "ready",
                        previewUrl: uploaded.photo_url,
                        photo: { url: uploaded.photo_url, public_id: uploaded.photo_public_id },
                        error: null,
                    })
                    releasePreview(key)
                    filesRef.current.delete(key)
                } catch (err) {
                    if (controller.signal.aborted) return
                    patch(key, {
                        status: "failed",
                        error: err instanceof Error ? err.message : "That photo didn't upload.",
                    })
                }
            })
        },
        [patch, releasePreview]
    )

    const pick = useCallback(
        (files: File[]) => {
            const room = Math.max(0, limit - itemsRef.current.length)
            const usable = files.filter((file) => validateMatchPhoto(file) === null)
            const refused = files.find((file) => validateMatchPhoto(file) !== null)
            const taken = usable.slice(0, room)

            setError(
                refused
                    ? validateMatchPhoto(refused)
                    : usable.length > room
                        ? `You can add ${room === 1 ? "1 more photo" : `${room} more photos`} to this match.`
                        : null
            )

            const added = taken.map((file): MatchPhotoItem => {
                nextKey += 1
                const key = `new-${nextKey}`
                const previewUrl = URL.createObjectURL(file)
                filesRef.current.set(key, file)
                objectUrlsRef.current.set(key, previewUrl)
                return { key, previewUrl, status: "uploading", photo: null, error: null }
            })
            commit([...itemsRef.current, ...added])
            added.forEach((item) => queueUpload(item.key))
        },
        [commit, limit, queueUpload]
    )

    const retry = useCallback(
        (key: string) => {
            patch(key, { status: "uploading", error: null })
            queueUpload(key)
        },
        [patch, queueUpload]
    )

    const remove = useCallback(
        (key: string) => {
            abortsRef.current.get(key)?.abort()
            abortsRef.current.delete(key)
            filesRef.current.delete(key)
            commit(itemsRef.current.filter((item) => item.key !== key))
            releasePreview(key)
            setError(null)
        },
        [commit, releasePreview]
    )

    /** Back to this list, whatever was picked since. */
    const reset = useCallback(
        (photos: MatchPhotoPayload[]) => {
            itemsRef.current.forEach((item) => remove(item.key))
            commit(photos.map(readyItem))
        },
        [commit, remove]
    )

    const settle = useCallback(async (): Promise<SettledPhotos> => {
        await chainRef.current
        const photos = readyPhotos(itemsRef.current)
        return {
            photos,
            failed: itemsRef.current.filter((item) => item.status === "failed").length,
            changed: !samePhotos(photos, saved),
        }
    }, [saved])

    const uploaded = readyPhotos(items)

    return {
        items,
        error,
        uploading: items.some((item) => item.status === "uploading"),
        /** Something was added or removed, whether or not it has landed yet. */
        touched: items.some((item) => item.status !== "ready") || !samePhotos(uploaded, clean),
        uploaded,
        pick,
        retry,
        remove,
        reset,
        settle,
    }
}

export type MatchPhotos = ReturnType<typeof useMatchPhotos>
