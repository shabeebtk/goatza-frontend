/**
 * Getting files into the admin media inbox: prepare on the device, upload
 * through the shared pipeline, then register.
 *
 * Nothing here is new upload code. It is the pieces every flow uses, wired the
 * way the recruitment wizard (photos) and the post composer (video) wire them:
 *
 * - a photo → `prepareImageForUpload` (the main WebP, or JPEG where the
 *   browser can't write WebP, + the 640px thumb);
 * - a video → `encodeVideo` (the full in-browser ladder) + `capturePoster`;
 * - one `uploadSignedBatch` per ≤ 10 files, signed as `"admin_inbox"` (PUTs
 *   with retries, re-signing into the same batch folder, multipart above
 *   16 MiB through `putVideoFor`);
 * - `registerInboxItemsApi` for what got there.
 *
 * The inbox takes no `source` kind: the media worker never sees these files.
 * So a file the browser cannot prepare is refused here with
 * {@link UNPREPARABLE_MESSAGE} — a photo `prepareImageForUpload` hands back
 * as `{ mode: "source" }` included — and the other files carry on.
 *
 * Every request is made as the PERSON (`INBOX_ACTOR`), like the inbox API.
 */

import { isImageFile } from "@/shared/constants/media"
import { isUploadCancellation } from "@/shared/services/apiError"
import { isImagePrepareError, preferredImageType } from "@/shared/services/imageVariants"
import {
    describeBlob,
    getUploadConfigApi,
    putVideoFor,
    uploadSignedBatch,
    type R2UploadEntry,
    type SignedBatchItem,
    type UploadFileDescriptor,
    type UploadProgressMeta,
} from "@/shared/services/mediaUpload"
import {
    capturePoster,
    encodeVideo,
    isVideoAudioLostError,
    isVideoPrepareError,
} from "@/shared/services/videoEncode"
import { prepareImageForUpload } from "@/shared/services/videoPrep"
import type { RequestActor } from "@/core/api/axios"

import type { InboxRegisterItem } from "../types"

export const INBOX_UPLOAD_TYPE = "admin_inbox" as const
export const INBOX_FLOW = "admin_inbox" as const
export const INBOX_ACTOR: RequestActor = { type: "user" }

/** The server registers (and signs) at most this many files at a time. */
export const INBOX_BATCH_SIZE = 10

/** The server's cap on one video, the same as a post's. */
export const INBOX_MAX_VIDEO_BYTES = 80 * 1024 * 1024

export const UNPREPARABLE_MESSAGE =
    "This file couldn't be prepared here. Try a screenshot or another format."

/** Shown on a done row when the browser could only keep the picture. */
export const SOUND_DROPPED_NOTE = "Uploaded without sound: this browser couldn't keep it."

/** The posts / recruitment photo settings; the format is asked at run time. */
const IMAGE_COMPRESSION_OPTIONS = {
    maxSizeMB: 2.5,
    maxWidthOrHeight: 2560,
    initialQuality: 0.9,
    useWebWorker: true,
}

/** Containers the browser may encode itself (videoPrep's list). */
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "webm"])

/** A file this browser can't turn into something the inbox takes. */
export class UnpreparableFileError extends Error {
    constructor(readonly original?: unknown) {
        super(UNPREPARABLE_MESSAGE)
        this.name = "UnpreparableFileError"
    }
}

export const isUnpreparableFileError = (err: unknown): err is UnpreparableFileError =>
    err instanceof UnpreparableFileError

export type PreparedInboxFile =
    | { kind: "image"; full: File; thumb: File; width: number; height: number }
    | {
          kind: "video"
          video: Blob
          poster: Blob
          width: number
          height: number
          duration: number
          audioDropped: boolean
      }

export const isVideoFile = (file: File): boolean => {
    if (file.type.startsWith("video/")) return true
    const untyped = file.type === "" || file.type === "application/octet-stream"
    const dot = file.name.lastIndexOf(".")
    return untyped && dot > 0 && VIDEO_EXTENSIONS.has(file.name.slice(dot + 1).toLowerCase())
}

/** What the picked file is, before anything is decoded. */
export const fileKind = (file: File): "image" | "video" | null =>
    isVideoFile(file) ? "video" : isImageFile(file) ? "image" : null

export type PrepareOptions = {
    signal?: AbortSignal
    /** 0..1 of the preparing step (a video's encode). */
    onProgress?: (fraction: number) => void
}

/**
 * The upload-ready files for one pick, or {@link UnpreparableFileError}.
 * A cancel propagates untouched (callers stay silent on it).
 */
export async function prepareInboxFile(
    file: File,
    { signal, onProgress }: PrepareOptions = {}
): Promise<PreparedInboxFile> {
    const kind = fileKind(file)
    if (!kind) throw new UnpreparableFileError()

    if (kind === "image") {
        try {
            const ready = await prepareImageForUpload(
                file,
                { ...IMAGE_COMPRESSION_OPTIONS, fileType: await preferredImageType() },
                { flow: INBOX_FLOW, signal }
            )
            if (ready.mode === "source") throw new UnpreparableFileError()
            return { kind: "image", full: ready.full, thumb: ready.thumb, width: ready.width, height: ready.height }
        } catch (err) {
            if (isImagePrepareError(err)) throw new UnpreparableFileError(err)
            throw err
        }
    }

    try {
        // The full ladder, not videoPrep's server-fallback plan: there is no
        // server conversion behind the inbox. The sound is kept whenever the
        // browser can; when it cannot, the picture still goes (and the row
        // says so) rather than refusing a clip Claude mostly needs to see.
        const encoded = await encodeVideo(file, {
            maxBytes: INBOX_MAX_VIDEO_BYTES,
            onProgress,
            signal,
            allowSilentAudio: true,
            flow: INBOX_FLOW,
        })
        // From the ENCODED blob (normally H.264 MP4, which every browser can
        // decode a frame from), exactly as a post does.
        const poster = await capturePoster(encoded.blob, { mode: "feed", flow: INBOX_FLOW, size: encoded })
        const duration = Math.round(encoded.duration || 0)
        return {
            kind: "video",
            video: encoded.blob,
            poster,
            width: encoded.width,
            height: encoded.height,
            duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
            audioDropped: encoded.audioDropped,
        }
    } catch (err) {
        if (signal?.aborted || isUploadCancellation(err)) throw err
        if (isVideoPrepareError(err) || isVideoAudioLostError(err)) throw new UnpreparableFileError(err)
        throw err
    }
}

/** An encoded video's descriptor (posts' `describeVideo`): mp4 unless webm. */
const describeVideoBlob = (blob: Blob): UploadFileDescriptor => ({
    content_type: blob.type === "video/webm" ? "video/webm" : "video/mp4",
    size_bytes: blob.size,
    kind: "video",
})

export type BatchFile = {
    id: string
    name: string
    prepared: PreparedInboxFile
}

export type BatchCallbacks = {
    signal?: AbortSignal
    /** 0..1 of this file's bytes, with the PUT's retry state. */
    onProgress?: (id: string, fraction: number, meta?: UploadProgressMeta) => void
    /** Both of this file's objects are in the bucket. */
    onUploaded?: (id: string, item: InboxRegisterItem) => void
}

/**
 * Upload ≤ {@link INBOX_BATCH_SIZE} prepared files in ONE signed batch
 * (`[main, thumb]` per file, in order). Resolves with the register item of
 * every file whose two objects both arrived; rejects with the batch's error
 * when one did not, after `onUploaded` has fired for the files before it.
 */
export async function uploadInboxBatch(
    files: BatchFile[],
    { signal, onProgress, onUploaded }: BatchCallbacks = {}
): Promise<InboxRegisterItem[]> {
    if (files.length > INBOX_BATCH_SIZE) throw new Error(`At most ${INBOX_BATCH_SIZE} files a batch`)

    const done: InboxRegisterItem[] = []
    const items = files.flatMap(({ id, name, prepared }): SignedBatchItem[] => {
        let main: R2UploadEntry | null = null
        const report = (fraction: number, meta?: UploadProgressMeta) => {
            if (!signal?.aborted) onProgress?.(id, Math.max(0, Math.min(1, fraction)), meta)
        }
        const mainBlob = prepared.kind === "image" ? prepared.full : prepared.video
        const thumbBlob = prepared.kind === "image" ? prepared.thumb : prepared.poster
        const mainDescriptor = prepared.kind === "image" ? describeBlob(prepared.full, "image") : describeVideoBlob(prepared.video)

        return [
            {
                blob: mainBlob,
                descriptor: mainDescriptor,
                // The main file is nearly all of the bytes; the thumb is the
                // last stretch.
                onProgress: (loaded, total, meta) => report(total > 0 ? (loaded / total) * 0.95 : 0, meta),
                onUploaded: (entry) => {
                    main = entry
                },
                ...(prepared.kind === "video" ? { put: putVideoFor(INBOX_UPLOAD_TYPE, undefined, INBOX_ACTOR) } : {}),
            },
            {
                blob: thumbBlob,
                descriptor: describeBlob(thumbBlob, "thumb"),
                onProgress: (loaded, total) => report(0.95 + (total > 0 ? (loaded / total) * 0.05 : 0)),
                // From the entries ACTUALLY uploaded to: a re-sign can swap
                // them part-way through the batch.
                onUploaded: (thumb) => {
                    if (!main) return
                    const item: InboxRegisterItem = {
                        key: main.key,
                        thumbnail_key: thumb.key,
                        kind: prepared.kind,
                        content_type: mainDescriptor.content_type,
                        size_bytes: mainBlob.size,
                        ...(prepared.width > 0 ? { width: prepared.width } : {}),
                        ...(prepared.height > 0 ? { height: prepared.height } : {}),
                        ...(prepared.kind === "video" && prepared.duration > 0 ? { duration: prepared.duration } : {}),
                        ...(name ? { original_name: name.slice(0, 255) } : {}),
                    }
                    done.push(item)
                    onUploaded?.(id, item)
                },
            },
        ]
    })

    await uploadSignedBatch(items, {
        sign: (descriptors, batchId) =>
            getUploadConfigApi(INBOX_UPLOAD_TYPE, descriptors, undefined, signal, batchId, INBOX_ACTOR),
        signal,
        flow: INBOX_FLOW,
    })
    return done
}

/** Split into the server's batch size, keeping the order. */
export function chunk<T>(list: T[], size = INBOX_BATCH_SIZE): T[][] {
    const out: T[][] = []
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
    return out
}
