/**
 * The player card's photo, made drawable before the render. The renderer draws
 * nothing at all for a WebP (no photo, no silhouette), and a WebP is what most
 * Android phones upload, so these pin that one is converted, that a drawable
 * one goes in as it is, and that anything else ends in the silhouette (null),
 * never an error. sharp is real here: it is what converts in production.
 */

import sharp from "sharp"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { drawablePhoto, imageKind } from "./cardPhoto"

const PHOTO = "https://media.goatza.test/users/u1/profile.webp?v=1"

const solid = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } } })

let reply: () => Response | Promise<Response>
const asked: { url: string; init?: RequestInit }[] = []

beforeEach(() => {
    asked.length = 0
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        asked.push({ url: String(input), init })
        return reply()
    })
})

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

const bytesOf = (dataUrl: string) => Buffer.from(dataUrl.split(",")[1], "base64")

describe("imageKind", () => {
    it("reads the type from the bytes", async () => {
        expect(imageKind(await solid(2, 2).png().toBuffer())).toBe("png")
        expect(imageKind(await solid(2, 2).jpeg().toBuffer())).toBe("jpeg")
        expect(imageKind(await solid(2, 2).gif().toBuffer())).toBe("gif")
        expect(imageKind(await solid(2, 2).webp().toBuffer())).toBe("webp")
        expect(imageKind(new Uint8Array([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]))).toBe("avif")
    })

    it("knows nothing else", () => {
        expect(imageKind(new TextEncoder().encode("<!DOCTYPE html><html>"))).toBeNull()
        expect(imageKind(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]))).toBeNull() // a WAV
        expect(imageKind(new Uint8Array([]))).toBeNull()
    })
})

describe("drawablePhoto", () => {
    it("turns a WebP into a PNG the renderer can draw", async () => {
        const webp = await solid(40, 50).webp().toBuffer()
        reply = () => new Response(new Uint8Array(webp), { headers: { "content-type": "image/webp" } })
        const out = await drawablePhoto(PHOTO)
        expect(out).toMatch(/^data:image\/png;base64,/)
        const png = bytesOf(out!)
        expect(imageKind(png)).toBe("png")
        const meta = await sharp(png).metadata()
        expect([meta.width, meta.height]).toEqual([40, 50])
        expect(asked).toHaveLength(1)
        expect(asked[0].url).toBe(PHOTO)
        expect(asked[0].init).toMatchObject({ cache: "no-store" })
    })

    it("makes a big one at most 900px on its longer side", async () => {
        const webp = await solid(1800, 2400).webp().toBuffer()
        reply = () => new Response(new Uint8Array(webp))
        const meta = await sharp(bytesOf((await drawablePhoto(PHOTO))!)).metadata()
        expect([meta.width, meta.height]).toEqual([675, 900])
    })

    it("keeps more of a cover, which spans the card", async () => {
        const webp = await solid(1800, 700).webp().toBuffer()
        reply = () => new Response(new Uint8Array(webp))
        const meta = await sharp(bytesOf((await drawablePhoto(PHOTO, { maxSide: 1400 }))!)).metadata()
        expect(meta.width).toBe(1400)
    })

    it.each(["png", "jpeg", "gif"] as const)("hands a %s over as it is, once", async (kind) => {
        const bytes = await solid(3, 3)[kind]().toBuffer()
        reply = () => new Response(new Uint8Array(bytes), { headers: { "content-type": "application/octet-stream" } })
        const out = await drawablePhoto("https://media.goatza.test/users/u1/profile.jpg")
        expect(out).toBe(`data:image/${kind};base64,${bytes.toString("base64")}`)
    })

    it("goes by the bytes, not the name or the header", async () => {
        const jpeg = await solid(3, 3).jpeg().toBuffer()
        reply = () => new Response(new Uint8Array(jpeg), { headers: { "content-type": "image/webp" } })
        expect(await drawablePhoto(PHOTO)).toMatch(/^data:image\/jpeg;base64,/)
    })

    it("asks for nothing without a photo", async () => {
        reply = () => new Response("")
        expect(await drawablePhoto(null)).toBeNull()
        expect(await drawablePhoto(undefined)).toBeNull()
        expect(await drawablePhoto("")).toBeNull()
        expect(await drawablePhoto("/media/profile.webp")).toBeNull()
        expect(await drawablePhoto("javascript:alert(1)")).toBeNull()
        expect(asked).toHaveLength(0)
    })

    it("is the silhouette when the photo can't be had", async () => {
        reply = () => new Response("gone", { status: 404 })
        expect(await drawablePhoto(PHOTO)).toBeNull()

        reply = () => new Response("<html>not an image</html>", { headers: { "content-type": "image/png" } })
        expect(await drawablePhoto(PHOTO)).toBeNull()

        reply = () => { throw new TypeError("fetch failed") }
        expect(await drawablePhoto(PHOTO)).toBeNull()

        reply = () => new Response(new Uint8Array(10), { headers: { "content-length": String(9 * 1024 * 1024) } })
        expect(await drawablePhoto(PHOTO)).toBeNull()
    })

    it("is the silhouette when a WebP won't convert", async () => {
        // The right header and nothing behind it.
        reply = () => new Response(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2]))
        expect(await drawablePhoto(PHOTO)).toBeNull()
    })

    it("gives up on a photo that takes too long", async () => {
        reply = () =>
            new Promise<Response>((_, reject) => {
                const signal = asked[asked.length - 1].init?.signal
                signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
            })
        expect(await drawablePhoto(PHOTO, { timeoutMs: 20 })).toBeNull()
    })
})
