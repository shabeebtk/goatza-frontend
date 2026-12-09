// @vitest-environment jsdom
/**
 * /admin/inbox, adding files. What this pins, through the page with the
 * shared media functions mocked at their own modules:
 * - photos and videos go through the shared prepare / upload functions,
 *   signed as "admin_inbox", in signed batches of at most ten files, and each
 *   batch is registered with the keys and thumbnail keys it ACTUALLY
 *   uploaded to (POST /admin-mcp/inbox, as the person);
 * - a file whose upload fails shows Retry and the others carry on; Retry
 *   uploads that file alone without preparing it again;
 * - a file the browser can't prepare (or that is neither a photo nor a video)
 *   shows its sentence and stays out of the batch;
 * - leaving the page while files are moving asks first.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { UploadError, type SignedBatchItem } from "@/shared/services/mediaUpload"

import AdminInboxPage from "./AdminInboxPage"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: vi.fn() }))
const prep = vi.hoisted(() => ({ prepareImageForUpload: vi.fn() }))
const variants = vi.hoisted(() => ({ preferredImageType: vi.fn() }))
const encode = vi.hoisted(() => ({ encodeVideo: vi.fn(), capturePoster: vi.fn() }))
const media = vi.hoisted(() => ({
    uploadSignedBatch: vi.fn(),
    getUploadConfigApi: vi.fn(),
    putVideoFor: vi.fn(),
}))

vi.mock("@/core/api/axios", () => ({
    default: { get: mocks.get, post: mocks.post, patch: vi.fn(), delete: vi.fn() },
    withActor: () => ({}),
}))
vi.mock("next/navigation", () => ({ notFound: vi.fn() }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/hooks/useScreenWakeLock", () => ({ useScreenWakeLock: () => undefined }))
vi.mock("@/shared/components/ui/UploadOverlay/UploadOverlay", () => ({ retryLabelFor: () => null }))
vi.mock("@/shared/components/ImageLightbox/MediaLightbox", () => ({ default: () => null }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({ default: () => null }))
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

const UNPREPARABLE = "This file couldn't be prepared here. Try a screenshot or another format."

const ok = (data: unknown) => ({ data: { data } })
const photo = (name: string) => new File([new Uint8Array(8)], name, { type: "image/jpeg" })
const clip = (name: string) => new File([new Uint8Array(8)], name, { type: "video/quicktime" })
const webp = (name: string, size: number) => new File([new Uint8Array(size)], name, { type: "image/webp" })

/** prepareImageForUpload as the shared helper answers for a photo it can open. */
const preparesEveryPhoto = () =>
    prep.prepareImageForUpload.mockImplementation(async (file: File) => ({
        mode: "ready",
        full: webp(file.name.replace(/\.\w+$/, ".webp"), 300),
        thumb: webp(file.name.replace(/\.\w+$/, "-thumb.webp"), 40),
        width: 1600,
        height: 900,
    }))

let batchNo = 0
const entryFor = (batch: number, i: number) => ({
    method: "PUT" as const,
    upload_url: `https://r2.example.com/admin/inbox/b${batch}/${i}?X-Amz-Signature=x`,
    key: `admin/inbox/b${batch}/${i}.webp`,
    public_url: `https://media.example.com/admin/inbox/b${batch}/${i}.webp`,
    headers: {},
    expires_in: 3600,
    expires_at: 0,
})

/** uploadSignedBatch: every item up, in order; optionally a final failure at item `failAt`. */
const batchUploads = (failAt?: (call: number) => number | undefined) =>
    media.uploadSignedBatch.mockImplementation(async (items: SignedBatchItem[]) => {
        batchNo += 1
        const call = batchNo
        const stop = failAt?.(call)
        const entries = items.map((_, i) => entryFor(call, i))
        for (let i = 0; i < items.length; i++) {
            if (i === stop) throw new UploadError("NETWORK", { totalBytes: items[i].blob.size })
            items[i].onProgress?.(1, 1)
            items[i].onUploaded?.(entries[i])
        }
        return { entries, tempPostId: `b${call}` }
    })

const registers = () =>
    mocks.post.mockImplementation(async () => ok({ items: [] }))

const renderPage = async () => {
    render(
        <QueryClientProvider
            client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
        >
            <AdminInboxPage />
        </QueryClientProvider>
    )
    await screen.findByRole("heading", { level: 1, name: "Media inbox" })
}

const pick = (...files: File[]) =>
    fireEvent.change(screen.getByTestId("inbox-file-input"), { target: { files } })

const row = (name: string) => screen.getByRole("listitem", { name })

const registeredBodies = () =>
    mocks.post.mock.calls.filter(([url]) => url === "/admin-mcp/inbox").map(([, body]) => body.items)

beforeEach(() => {
    for (const group of [mocks, prep, variants, encode, media]) {
        for (const mock of Object.values(group)) mock.mockReset()
    }
    batchNo = 0
    mocks.get.mockResolvedValue(ok({ items: [] }))
    variants.preferredImageType.mockResolvedValue("image/webp")
    media.putVideoFor.mockReturnValue(vi.fn())
})

afterEach(cleanup)

describe("AdminInboxPage uploads", () => {
    it("twelve photos: two signed batches (10 + 2) as admin_inbox, each registered with its keys", async () => {
        preparesEveryPhoto()
        batchUploads()
        registers()
        await renderPage()

        const names = Array.from({ length: 12 }, (_, i) => `p${i + 1}.jpg`)
        pick(...names.map(photo))

        await waitFor(() => expect(screen.getAllByText("Done")).toHaveLength(12), { timeout: 4000 })

        // The shared prepare, once per photo, for this flow.
        expect(prep.prepareImageForUpload).toHaveBeenCalledTimes(12)
        expect(prep.prepareImageForUpload.mock.calls[0][2]).toMatchObject({ flow: "admin_inbox" })

        // Two signed batches: ten files (20 objects), then two (4).
        expect(media.uploadSignedBatch).toHaveBeenCalledTimes(2)
        expect(media.uploadSignedBatch.mock.calls.map(([items]) => items.length)).toEqual([20, 4])
        expect(media.uploadSignedBatch.mock.calls[0][1]).toMatchObject({ flow: "admin_inbox" })
        await media.uploadSignedBatch.mock.calls[0][1].sign([], undefined)
        expect(media.getUploadConfigApi.mock.calls[0][0]).toBe("admin_inbox")
        expect(media.getUploadConfigApi.mock.calls[0][5]).toEqual({ type: "user" })

        // Each batch registered, as the person, with the keys it uploaded to.
        const bodies = registeredBodies()
        expect(bodies.map((items) => items.length)).toEqual([10, 2])
        expect(bodies[0][0]).toEqual({
            key: "admin/inbox/b1/0.webp",
            thumbnail_key: "admin/inbox/b1/1.webp",
            kind: "image",
            content_type: "image/webp",
            size_bytes: 300,
            width: 1600,
            height: 900,
            original_name: "p1.jpg",
        })
        expect(bodies[1][1]).toMatchObject({
            key: "admin/inbox/b2/2.webp",
            thumbnail_key: "admin/inbox/b2/3.webp",
            original_name: "p12.jpg",
        })
        expect(mocks.post.mock.calls[0][2]).toEqual({ actor: { type: "user" }, timeout: 30_000 })

        // The list is read again once they are in.
        await waitFor(() => expect(mocks.get.mock.calls.length).toBeGreaterThan(1))
    })

    it("a video is encoded, gets a poster, and goes up through the multipart-capable put", async () => {
        preparesEveryPhoto()
        const blob = new Blob([new Uint8Array(500)], { type: "video/mp4" })
        encode.encodeVideo.mockResolvedValue({ blob, width: 1280, height: 720, duration: 42, audioDropped: false })
        encode.capturePoster.mockResolvedValue(new Blob([new Uint8Array(30)], { type: "image/jpeg" }))
        batchUploads()
        registers()
        await renderPage()

        pick(photo("ground.jpg"), clip("drill.mov"))
        await waitFor(() => expect(screen.getAllByText("Done")).toHaveLength(2))

        expect(encode.encodeVideo.mock.calls[0][1]).toMatchObject({ flow: "admin_inbox", maxBytes: 80 * 1024 * 1024 })
        expect(encode.capturePoster.mock.calls[0][0]).toBe(blob)
        expect(media.putVideoFor).toHaveBeenCalledWith("admin_inbox", undefined, { type: "user" })

        const [items] = media.uploadSignedBatch.mock.calls[0]
        expect(items.map((item: SignedBatchItem) => item.descriptor.kind)).toEqual(["image", "thumb", "video", "thumb"])
        expect(registeredBodies()[0][1]).toEqual({
            key: "admin/inbox/b1/2.webp",
            thumbnail_key: "admin/inbox/b1/3.webp",
            kind: "video",
            content_type: "video/mp4",
            size_bytes: 500,
            width: 1280,
            height: 720,
            duration: 42,
            original_name: "drill.mov",
        })
    })

    it("a failed file shows Retry and the others carry on; Retry sends it alone", async () => {
        preparesEveryPhoto()
        // First batch: a.jpg's two objects go up, then b.jpg's main file fails.
        batchUploads((call) => (call === 1 ? 2 : undefined))
        registers()
        await renderPage()

        pick(photo("a.jpg"), photo("b.jpg"), photo("c.jpg"))

        await waitFor(() => expect(within(row("c.jpg")).getByText("Done")).toBeTruthy())
        expect(within(row("a.jpg")).getByText("Done")).toBeTruthy()
        const failed = row("b.jpg")
        expect(within(failed).getByText("Failed")).toBeTruthy()
        expect(within(failed).getByRole("alert").textContent).toContain("UPLOAD_NETWORK")

        // c.jpg went up in a fresh batch of its own; a and c were registered together.
        expect(media.uploadSignedBatch.mock.calls[1][0]).toHaveLength(2)
        expect(registeredBodies()).toEqual([
            [
                expect.objectContaining({ key: "admin/inbox/b1/0.webp", original_name: "a.jpg" }),
                expect.objectContaining({ key: "admin/inbox/b2/0.webp", original_name: "c.jpg" }),
            ],
        ])

        fireEvent.click(within(failed).getByRole("button", { name: "Retry" }))
        await waitFor(() => expect(within(row("b.jpg")).getByText("Done")).toBeTruthy())

        // Not prepared again: three prepares in all.
        expect(prep.prepareImageForUpload).toHaveBeenCalledTimes(3)
        expect(media.uploadSignedBatch).toHaveBeenCalledTimes(3)
        expect(media.uploadSignedBatch.mock.calls[2][0]).toHaveLength(2)
        expect(registeredBodies()[1]).toEqual([expect.objectContaining({ key: "admin/inbox/b3/0.webp", original_name: "b.jpg" })])
    })

    it("a file the browser can't prepare says so, and the others go up", async () => {
        prep.prepareImageForUpload.mockImplementation(async (file: File) =>
            file.name === "odd.heic"
                ? { mode: "source" }
                : { mode: "ready", full: webp("ok.webp", 300), thumb: webp("ok-thumb.webp", 40), width: 10, height: 10 }
        )
        batchUploads()
        registers()
        await renderPage()

        const pdf = new File([new Uint8Array(8)], "terms.pdf", { type: "application/pdf" })
        pick(photo("odd.heic"), pdf, photo("fine.jpg"))

        await waitFor(() => expect(within(row("fine.jpg")).getByText("Done")).toBeTruthy())
        for (const name of ["odd.heic", "terms.pdf"]) {
            const refused = row(name)
            expect(within(refused).getByText(UNPREPARABLE)).toBeTruthy()
            expect(within(refused).queryByRole("button", { name: "Retry" })).toBeNull()
            expect(within(refused).getByRole("button", { name: `Dismiss ${name}` })).toBeTruthy()
        }

        expect(media.uploadSignedBatch).toHaveBeenCalledTimes(1)
        expect(media.uploadSignedBatch.mock.calls[0][0]).toHaveLength(2)
        expect(registeredBodies()).toEqual([[expect.objectContaining({ original_name: "fine.jpg" })]])

        fireEvent.click(within(row("odd.heic")).getByRole("button", { name: "Dismiss odd.heic" }))
        expect(screen.queryByRole("listitem", { name: "odd.heic" })).toBeNull()
    })

    it("asks before the page is left while files are moving, and not after", async () => {
        let finish: (value: unknown) => void = () => undefined
        prep.prepareImageForUpload.mockReturnValue(new Promise((resolve) => (finish = resolve)))
        batchUploads()
        registers()
        await renderPage()

        pick(photo("slow.jpg"))
        await waitFor(() => expect(within(row("slow.jpg")).getByText("Preparing…")).toBeTruthy())
        expect(within(row("slow.jpg")).getByRole("progressbar")).toBeTruthy()

        const leaving = new Event("beforeunload", { cancelable: true })
        window.dispatchEvent(leaving)
        expect(leaving.defaultPrevented).toBe(true)

        finish({ mode: "ready", full: webp("s.webp", 300), thumb: webp("s-thumb.webp", 40), width: 10, height: 10 })
        await waitFor(() => expect(within(row("slow.jpg")).getByText("Done")).toBeTruthy())

        const after = new Event("beforeunload", { cancelable: true })
        window.dispatchEvent(after)
        expect(after.defaultPrevented).toBe(false)
    })
})
