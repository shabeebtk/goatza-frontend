/**
 * Getting files into the inbox. What this pins: a photo goes through the
 * shared `prepareImageForUpload` with the posts / recruitment settings and the
 * app-wide 640px thumb; a video through `encodeVideo` (80 MB, the full
 * ladder) and `capturePoster` from the ENCODED blob; a file the browser can't
 * prepare — a coded prepare failure, a photo the shared helper would hand to
 * the server, or something that is neither — is UNPREPARABLE_MESSAGE; a
 * cancel passes through untouched. A batch is ONE `uploadSignedBatch` of
 * `[main, thumb]` pairs signed as "admin_inbox" as the person (a re-sign
 * names its batch), videos through `putVideoFor("admin_inbox")`, register
 * items built from the entries ACTUALLY uploaded to, and never more than ten
 * files.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

import { ImagePrepareError } from "@/shared/services/imageVariants"
import type { R2UploadEntry, SignedBatchItem } from "@/shared/services/mediaUpload"
import { VideoAudioLostError, VideoPrepareError } from "@/shared/services/videoEncode"

const prep = vi.hoisted(() => ({ prepareImageForUpload: vi.fn() }))
const variants = vi.hoisted(() => ({ preferredImageType: vi.fn() }))
const encode = vi.hoisted(() => ({ encodeVideo: vi.fn(), capturePoster: vi.fn() }))
const media = vi.hoisted(() => ({
    uploadSignedBatch: vi.fn(),
    getUploadConfigApi: vi.fn(),
    putVideoFor: vi.fn(),
}))

vi.mock("@/core/api/axios", () => ({ default: { get: vi.fn(), post: vi.fn() }, withActor: () => ({}) }))
vi.mock("@/shared/services/videoPrep", () => prep)
vi.mock("@/shared/services/imageVariants", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/shared/services/imageVariants")>()),
    ...variants,
}))
vi.mock("@/shared/services/videoEncode", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/shared/services/videoEncode")>()),
    ...encode,
}))
vi.mock("@/shared/services/mediaUpload", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/shared/services/mediaUpload")>()),
    ...media,
}))

import {
    INBOX_BATCH_SIZE,
    prepareInboxFile,
    UNPREPARABLE_MESSAGE,
    uploadInboxBatch,
    type BatchFile,
} from "./inboxUpload"

const PERSON = { type: "user" }
const MB = 1024 * 1024

const photo = (name = "ground.jpg") => new File([new Uint8Array(8)], name, { type: "image/jpeg" })
const clip = (name = "drill.mov") => new File([new Uint8Array(8)], name, { type: "video/quicktime" })
const webp = (name: string, size = 100) => new File([new Uint8Array(size)], name, { type: "image/webp" })

const entry = (key: string): R2UploadEntry => ({
    method: "PUT",
    upload_url: `https://r2.example.com/${key}?X-Amz-Signature=x`,
    key,
    public_url: `https://media.example.com/${key}`,
    headers: {},
    expires_in: 3600,
    expires_at: 0,
})

/** Plays uploadSignedBatch: every item "uploaded" in order, keys by position. */
const uploadsEverything = () =>
    media.uploadSignedBatch.mockImplementation(async (items: SignedBatchItem[]) => {
        const entries = items.map((_, i) => entry(`admin/inbox/batch-1/${i}.bin`))
        items.forEach((item, i) => {
            item.onProgress?.(1, 1)
            item.onUploaded?.(entries[i])
        })
        return { entries, tempPostId: "batch-1" }
    })

const preparedImage = (id: string, name = `${id}.jpg`): BatchFile => ({
    id,
    name,
    prepared: { kind: "image", full: webp(`${id}.webp`, 300), thumb: webp(`${id}-thumb.webp`, 40), width: 2048, height: 1365 },
})

const preparedVideo = (id: string): BatchFile => ({
    id,
    name: `${id}.mov`,
    prepared: {
        kind: "video",
        video: new Blob([new Uint8Array(500)], { type: "video/mp4" }),
        poster: new Blob([new Uint8Array(30)], { type: "image/jpeg" }),
        width: 1280,
        height: 720,
        duration: 42,
        audioDropped: false,
    },
})

beforeEach(() => {
    for (const group of [prep, variants, encode, media]) {
        for (const mock of Object.values(group)) mock.mockReset()
    }
    variants.preferredImageType.mockResolvedValue("image/webp")
    media.putVideoFor.mockReturnValue(vi.fn())
})

describe("prepareInboxFile", () => {
    it("a photo: the shared prepare, posts' settings, the app-wide 640px thumb", async () => {
        const ready = { mode: "ready", full: webp("ground.webp"), thumb: webp("ground-thumb.webp"), width: 2048, height: 1365 }
        prep.prepareImageForUpload.mockResolvedValue(ready)

        const prepared = await prepareInboxFile(photo())

        const [file, options, ctx, extra] = prep.prepareImageForUpload.mock.calls[0]
        expect(file.name).toBe("ground.jpg")
        expect(options).toEqual({
            maxSizeMB: 2.5,
            maxWidthOrHeight: 2560,
            initialQuality: 0.9,
            useWebWorker: true,
            fileType: "image/webp",
        })
        expect(ctx).toMatchObject({ flow: "admin_inbox" })
        // No thumbMaxDimension: makeThumb's own 640.
        expect(extra).toBeUndefined()
        expect(prepared).toEqual({ kind: "image", full: ready.full, thumb: ready.thumb, width: 2048, height: 1365 })
    })

    it("a video: encoded in the browser at the post cap, then a poster from the encoded blob", async () => {
        const blob = new Blob([new Uint8Array(500)], { type: "video/mp4" })
        const encoded = { blob, width: 1280, height: 720, duration: 41.6, audioDropped: false }
        const poster = new Blob([new Uint8Array(30)], { type: "image/jpeg" })
        encode.encodeVideo.mockResolvedValue(encoded)
        encode.capturePoster.mockResolvedValue(poster)

        const prepared = await prepareInboxFile(clip())

        expect(encode.encodeVideo.mock.calls[0][1]).toMatchObject({
            maxBytes: 80 * MB,
            flow: "admin_inbox",
            allowSilentAudio: true,
        })
        // The full ladder: there is no server conversion behind the inbox.
        expect(encode.encodeVideo.mock.calls[0][1]).not.toHaveProperty("serverFallback")
        expect(encode.capturePoster).toHaveBeenCalledWith(blob, { mode: "feed", flow: "admin_inbox", size: encoded })
        expect(prepared).toMatchObject({ kind: "video", video: blob, poster, width: 1280, height: 720, duration: 42 })
        expect(prep.prepareImageForUpload).not.toHaveBeenCalled()
    })

    it("a photo the browser can't open is refused here, never handed to the server", async () => {
        prep.prepareImageForUpload.mockResolvedValueOnce({ mode: "source" })
        await expect(prepareInboxFile(photo("a.heic"))).rejects.toThrow(UNPREPARABLE_MESSAGE)

        prep.prepareImageForUpload.mockRejectedValueOnce(
            new ImagePrepareError("IMAGE_DECODE_FAILED", {
                facts: { fileType: "image/heic", extension: "heic", size: 8, heic: true },
                steps: [],
            })
        )
        await expect(prepareInboxFile(photo("b.heic"))).rejects.toThrow(UNPREPARABLE_MESSAGE)
    })

    it("a video the browser can't convert is refused with the same sentence", async () => {
        encode.encodeVideo.mockRejectedValueOnce(new VideoPrepareError("NO_WEBCODECS", { facts: {} as never, steps: [] }))
        await expect(prepareInboxFile(clip())).rejects.toThrow(UNPREPARABLE_MESSAGE)

        encode.encodeVideo.mockRejectedValueOnce(new VideoAudioLostError())
        await expect(prepareInboxFile(clip())).rejects.toThrow(UNPREPARABLE_MESSAGE)
    })

    it("neither a photo nor a video: refused before anything is decoded", async () => {
        const pdf = new File([new Uint8Array(8)], "terms.pdf", { type: "application/pdf" })
        await expect(prepareInboxFile(pdf)).rejects.toThrow(UNPREPARABLE_MESSAGE)
        expect(prep.prepareImageForUpload).not.toHaveBeenCalled()
        expect(encode.encodeVideo).not.toHaveBeenCalled()
    })

    it("a cancel passes through as it is", async () => {
        const cancel = new Error("upload_cancelled")
        encode.encodeVideo.mockRejectedValueOnce(cancel)
        await expect(prepareInboxFile(clip())).rejects.toBe(cancel)
    })
})

describe("uploadInboxBatch", () => {
    it("one signed batch of [main, thumb] pairs, as admin_inbox, as the person", async () => {
        uploadsEverything()
        const signal = new AbortController().signal

        const registered = await uploadInboxBatch([preparedImage("a"), preparedVideo("b")], { signal })

        expect(media.uploadSignedBatch).toHaveBeenCalledTimes(1)
        const [items, options] = media.uploadSignedBatch.mock.calls[0]
        expect(items.map((item: SignedBatchItem) => item.descriptor)).toEqual([
            { content_type: "image/webp", size_bytes: 300, kind: "image" },
            { content_type: "image/webp", size_bytes: 40, kind: "thumb" },
            { content_type: "video/mp4", size_bytes: 500, kind: "video" },
            { content_type: "image/jpeg", size_bytes: 30, kind: "thumb" },
        ])
        // Only the video goes through the large-file put (multipart above 16 MiB).
        expect(items[0].put).toBeUndefined()
        expect(items[2].put).toBeDefined()
        expect(media.putVideoFor).toHaveBeenCalledWith("admin_inbox", undefined, PERSON)
        expect(options).toMatchObject({ signal, flow: "admin_inbox" })

        // The sign function: the batch type, no org, the batch id on a re-sign.
        await options.sign([{ content_type: "image/webp", size_bytes: 1, kind: "image" }], "batch-1")
        expect(media.getUploadConfigApi).toHaveBeenCalledWith(
            "admin_inbox",
            [{ content_type: "image/webp", size_bytes: 1, kind: "image" }],
            undefined,
            signal,
            "batch-1",
            PERSON
        )

        expect(registered).toEqual([
            {
                key: "admin/inbox/batch-1/0.bin",
                thumbnail_key: "admin/inbox/batch-1/1.bin",
                kind: "image",
                content_type: "image/webp",
                size_bytes: 300,
                width: 2048,
                height: 1365,
                original_name: "a.jpg",
            },
            {
                key: "admin/inbox/batch-1/2.bin",
                thumbnail_key: "admin/inbox/batch-1/3.bin",
                kind: "video",
                content_type: "video/mp4",
                size_bytes: 500,
                width: 1280,
                height: 720,
                duration: 42,
                original_name: "b.mov",
            },
        ])
    })

    it("reports each file's bytes and the files that arrived before a failure", async () => {
        const arrived: string[] = []
        const progress: number[] = []
        media.uploadSignedBatch.mockImplementation(async (items: SignedBatchItem[]) => {
            items[0].onProgress?.(50, 100)
            items[0].onUploaded?.(entry("k0"))
            items[1].onProgress?.(1, 1)
            items[1].onUploaded?.(entry("k1"))
            throw new Error("Network error while uploading (UPLOAD_NETWORK)")
        })

        await expect(
            uploadInboxBatch([preparedImage("a"), preparedImage("b")], {
                onProgress: (id, fraction) => id === "a" && progress.push(fraction),
                onUploaded: (id) => arrived.push(id),
            })
        ).rejects.toThrow("UPLOAD_NETWORK")
        expect(arrived).toEqual(["a"])
        expect(progress[0]).toBeCloseTo(0.475)
        expect(progress[progress.length - 1]).toBe(1)
    })

    it("never more than ten files in a batch", async () => {
        const eleven = Array.from({ length: INBOX_BATCH_SIZE + 1 }, (_, i) => preparedImage(`f${i}`))
        await expect(uploadInboxBatch(eleven)).rejects.toThrow("At most 10 files a batch")
        expect(media.uploadSignedBatch).not.toHaveBeenCalled()
    })
})
