"use client"

/**
 * The inbox's upload rows: one per picked file, each with its own progress
 * and its own outcome. Files run in picking order, ≤ 10 to a signed batch and
 * a register request, one group at a time (a picked file waits its turn).
 *
 * One file never stops the others:
 * - a file the browser can't prepare gets UNPREPARABLE_MESSAGE and is left out
 *   of the batch;
 * - a PUT that fails for good fails ITS row (Retry), and the files after it go
 *   up in a fresh batch; files before it are already in the bucket and are
 *   registered with the rest. A failure before any PUT (the signature request
 *   itself) fails every file still waiting in that batch;
 * - a failed register fails the rows it carried; Retry registers them again
 *   without uploading anything twice.
 *
 * What was prepared and what was uploaded is kept per row, so Retry starts
 * where the row stopped: a video is never encoded twice.
 *
 * Leaving the page mid-upload: the browser's leave prompt while any file is
 * still waiting, preparing, uploading or being added to the inbox (wider than
 * the upload queue's rule, because nothing here survives a reload: a file
 * still waiting its turn would be lost too), and the screen is kept awake
 * while bytes move. Navigating inside the app lets the work finish in the
 * background: what arrives is registered and shows on the next visit.
 */

import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"

import { retryLabelFor } from "@/shared/components/ui/UploadOverlay/UploadOverlay"
import { useScreenWakeLock } from "@/shared/hooks/useScreenWakeLock"
import { getApiErrorMessage } from "@/shared/services/apiError"
import { UploadError } from "@/shared/services/mediaUpload"

import { registerInboxItemsApi } from "../services/adminInbox.api"
import {
    chunk,
    fileKind,
    isUnpreparableFileError,
    prepareInboxFile,
    SOUND_DROPPED_NOTE,
    UNPREPARABLE_MESSAGE,
    uploadInboxBatch,
    type BatchFile,
    type PreparedInboxFile,
} from "../services/inboxUpload"
import type { InboxRegisterItem } from "../types"
import { adminInboxKeys } from "./adminInboxKeys"

export type UploadRowStatus =
    | "waiting"
    | "preparing"
    | "uploading"
    | "saving"
    | "done"
    | "failed"
    | "unpreparable"

export type UploadRow = {
    id: string
    name: string
    kind: "image" | "video" | null
    status: UploadRowStatus
    /** 0..1 for the whole row: preparing, then the bytes. */
    progress: number
    /** The failure, or a note on a done row. */
    message: string | null
    /** "Retrying… (2/4)" / "Resuming…" while a PUT starts over. */
    retryLabel: string | null
}

export const UPLOAD_FAILED_MESSAGE = "Couldn't upload this file. Try again."
export const REGISTER_FAILED_MESSAGE = "Uploaded, but couldn't add it to the inbox. Try again."

/** How much of a row's bar the preparing step takes. */
const prepareShare = (kind: UploadRow["kind"]) => (kind === "video" ? 0.7 : 0.1)

const BUSY: ReadonlySet<UploadRowStatus> = new Set(["waiting", "preparing", "uploading", "saving"])

type Work = {
    file: File
    prepared?: PreparedInboxFile
    uploaded?: InboxRegisterItem
}

export function useInboxUploads() {
    const queryClient = useQueryClient()
    const [rows, setRows] = useState<UploadRow[]>([])
    const work = useRef(new Map<string, Work>())
    const chain = useRef<Promise<void>>(Promise.resolve())
    const nextId = useRef(0)

    const patch = useCallback((id: string, change: Partial<UploadRow>) => {
        setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...change } : row)))
    }, [])

    const run = useCallback(
        async (ids: string[]) => {
            for (const group of chunk(ids)) {
                const ready: BatchFile[] = []
                const toRegister: { id: string; item: InboxRegisterItem }[] = []

                // 1. Prepare, one file at a time (two video encodes at once is
                //    what a phone runs out of memory on).
                for (const id of group) {
                    const job = work.current.get(id)
                    if (!job) continue
                    if (job.uploaded) {
                        toRegister.push({ id, item: job.uploaded })
                        continue
                    }
                    if (!job.prepared) {
                        const kind = fileKind(job.file)
                        patch(id, { status: "preparing", progress: 0, message: null, retryLabel: null })
                        try {
                            job.prepared = await prepareInboxFile(job.file, {
                                onProgress: (fraction) => patch(id, { progress: fraction * prepareShare(kind) }),
                            })
                        } catch (err) {
                            if (isUnpreparableFileError(err)) {
                                patch(id, { status: "unpreparable", progress: 0, message: UNPREPARABLE_MESSAGE })
                            } else {
                                patch(id, {
                                    status: "failed",
                                    progress: 0,
                                    message: getApiErrorMessage(err, UNPREPARABLE_MESSAGE),
                                })
                            }
                            continue
                        }
                    }
                    ready.push({ id, name: job.file.name, prepared: job.prepared })
                }

                // 2. Upload: one signed batch; after a failed file, a fresh
                //    batch for the files behind it.
                let remaining = ready
                while (remaining.length > 0) {
                    const arrived = new Set<string>()
                    for (const file of remaining) {
                        patch(file.id, { status: "uploading", message: null, retryLabel: null })
                    }
                    try {
                        await uploadInboxBatch(remaining, {
                            onProgress: (id, fraction, meta) => {
                                const share = prepareShare(work.current.get(id)?.prepared?.kind ?? null)
                                patch(id, { progress: share + fraction * (1 - share), retryLabel: retryLabelFor(meta) })
                            },
                            onUploaded: (id, item) => {
                                arrived.add(id)
                                const job = work.current.get(id)
                                if (job) job.uploaded = item
                                toRegister.push({ id, item })
                                patch(id, { status: "saving", progress: 1, retryLabel: null })
                            },
                        })
                        remaining = []
                    } catch (err) {
                        const message = getApiErrorMessage(err, UPLOAD_FAILED_MESSAGE)
                        const failedAt = remaining.findIndex((file) => !arrived.has(file.id))
                        if (failedAt < 0) break
                        // A PUT failed: that file only. Anything else (the
                        // signature request) failed the whole batch.
                        const failed = err instanceof UploadError ? [remaining[failedAt]] : remaining.slice(failedAt)
                        for (const file of failed) {
                            patch(file.id, { status: "failed", progress: 0, message, retryLabel: null })
                        }
                        remaining = err instanceof UploadError ? remaining.slice(failedAt + 1) : []
                    }
                }

                // 3. Register what arrived, in one request.
                if (toRegister.length === 0) continue
                for (const { id } of toRegister) patch(id, { status: "saving", progress: 1 })
                try {
                    await registerInboxItemsApi(toRegister.map(({ item }) => item))
                    for (const { id } of toRegister) {
                        const prepared = work.current.get(id)?.prepared
                        const note = prepared?.kind === "video" && prepared.audioDropped ? SOUND_DROPPED_NOTE : null
                        patch(id, { status: "done", progress: 1, message: note, retryLabel: null })
                        work.current.delete(id)
                    }
                    void queryClient.invalidateQueries({ queryKey: adminInboxKeys.lists() })
                } catch (err) {
                    const message = getApiErrorMessage(err, REGISTER_FAILED_MESSAGE)
                    for (const { id } of toRegister) patch(id, { status: "failed", progress: 1, message })
                }
            }
        },
        [patch, queryClient]
    )

    const enqueue = useCallback(
        (ids: string[]) => {
            chain.current = chain.current.then(() => run(ids)).catch(() => undefined)
        },
        [run]
    )

    const addFiles = useCallback(
        (files: File[]) => {
            if (files.length === 0) return
            const added: UploadRow[] = files.map((file) => {
                nextId.current += 1
                const id = `inbox-upload-${nextId.current}`
                work.current.set(id, { file })
                return {
                    id,
                    name: file.name || "Untitled",
                    kind: fileKind(file),
                    status: "waiting",
                    progress: 0,
                    message: null,
                    retryLabel: null,
                }
            })
            setRows((prev) => [...prev, ...added])
            enqueue(added.map((row) => row.id))
        },
        [enqueue]
    )

    const retry = useCallback(
        (id: string) => {
            if (!work.current.has(id)) return
            patch(id, { status: "waiting", progress: 0, message: null, retryLabel: null })
            enqueue([id])
        },
        [enqueue, patch]
    )

    /** Take a finished, failed or refused row off the list. */
    const dismiss = useCallback((id: string) => {
        work.current.delete(id)
        setRows((prev) => prev.filter((row) => row.id !== id || BUSY.has(row.status)))
    }, [])

    /** Clear every done row. */
    const clearDone = useCallback(() => {
        setRows((prev) => prev.filter((row) => row.status !== "done"))
    }, [])

    const busy = rows.some((row) => BUSY.has(row.status))
    const moving = rows.some((row) => row.status === "preparing" || row.status === "uploading")

    useScreenWakeLock(moving)

    useEffect(() => {
        if (!busy) return
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault()
            // Older browsers need the property set to show the prompt.
            event.returnValue = ""
        }
        window.addEventListener("beforeunload", onBeforeUnload)
        return () => window.removeEventListener("beforeunload", onBeforeUnload)
    }, [busy])

    return { rows, busy, addFiles, retry, dismiss, clearDone }
}
