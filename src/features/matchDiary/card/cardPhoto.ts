/**
 * A photo in a form the card renderer can draw, or null for what the card shows
 * without one (a silhouette, initials, the branded pattern). Every /card/ route
 * that draws a photo gets it from here.
 *
 * Satori (next/og) draws PNG, JPEG and GIF, and NOTHING for anything else: it
 * logs "Unsupported image type: image/webp" and leaves the slot empty, not even
 * the silhouette. A WebP is exactly what Chrome and Android upload as a profile
 * photo (`preferredImageType()`), so most Android players would get a card with
 * a hole where they should be.
 *
 * So the photo is fetched here, once, before the render:
 *   - PNG / JPEG / GIF go in as a data URL, so Satori doesn't fetch it again;
 *   - WebP / AVIF become a PNG with sharp (the image library Next itself uses,
 *     loaded only on this path), at most 900px on a side (`maxSide`);
 *   - anything else, a failed or slow fetch, or a sharp that won't load → null,
 *     and the card draws the silhouette.
 */

/** Generous: profile photos are compressed to ≤ 2 MB before upload. */
const MAX_BYTES = 8 * 1024 * 1024
const TIMEOUT_MS = 4000
const MAX_SIDE = 900

export type ImageKind = "png" | "jpeg" | "gif" | "webp" | "avif"

const startsWith = (bytes: Uint8Array, signature: (number | null)[], offset = 0) =>
    bytes.length >= offset + signature.length &&
    signature.every((byte, i) => byte === null || bytes[offset + i] === byte)

/** What the bytes are, from their first few (the header can't be trusted). */
export function imageKind(bytes: Uint8Array): ImageKind | null {
    if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png"
    if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg"
    if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "gif"
    // "RIFF" <size> "WEBP"
    if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "webp"
    // <size> "ftyp" "avif" | "avis"
    if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69], 4)) return "avif"
    return null
}

const dataUrl = (type: string, bytes: Uint8Array) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`

async function toPng(bytes: Uint8Array, tag: string, maxSide: number): Promise<Uint8Array | null> {
    try {
        const { default: sharp } = await import("sharp")
        return await sharp(bytes)
            .rotate()
            .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
            .png()
            .toBuffer()
    } catch (error) {
        console.error(`[${tag}] Couldn't convert the photo: ${error instanceof Error ? error.message : String(error)}`)
        return null
    }
}

export async function drawablePhoto(
    url: string | null | undefined,
    {
        tag = "card",
        timeoutMs = TIMEOUT_MS,
        maxSide = MAX_SIDE,
    }: { tag?: string; timeoutMs?: number; maxSide?: number } = {}
): Promise<string | null> {
    if (!url || !/^https?:\/\//.test(url)) return null
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" })
        if (!response.ok) {
            console.error(`[${tag}] Photo answered ${response.status}`)
            return null
        }
        const declared = Number(response.headers.get("content-length") ?? 0)
        if (declared > MAX_BYTES) return null
        const bytes = new Uint8Array(await response.arrayBuffer())
        if (bytes.length > MAX_BYTES) return null
        const kind = imageKind(bytes)
        if (kind === "png" || kind === "jpeg" || kind === "gif") return dataUrl(`image/${kind}`, bytes)
        if (kind === "webp" || kind === "avif") {
            const png = await toPng(bytes, tag, maxSide)
            return png ? dataUrl("image/png", png) : null
        }
        console.error(`[${tag}] The photo isn't an image the card can draw`)
        return null
    } catch (error) {
        console.error(`[${tag}] Photo fetch failed: ${error instanceof Error ? error.message : String(error)}`)
        return null
    } finally {
        clearTimeout(timer)
    }
}
