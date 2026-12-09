/**
 * Fetching a session's share image from /card/session/<id>. The route reads
 * the caller's bearer token (an `<img src>` sends none), so the image is
 * fetched here with it and shown as a blob. The token is made fresh first: an
 * expired one reaches the API as a 401, which the route turns into the same
 * 404 as "not yours", and the sheet could not tell the two apart.
 */

import { ensureFreshToken } from "@/core/auth/refreshManager"

import type { CardDesign, SessionCardFormat } from "./SessionCard"

export const sessionCardUrl = (sessionId: string, design: CardDesign, format: SessionCardFormat): string =>
    `/card/session/${encodeURIComponent(sessionId)}?design=${design}&format=${format}`

export const sessionCardFileName = (localDate: string): string => `goatza-session-${localDate}.png`

export async function fetchSessionCardBlob(
    sessionId: string,
    design: CardDesign,
    format: SessionCardFormat,
    signal?: AbortSignal
): Promise<Blob> {
    const token = await ensureFreshToken()
    const response = await fetch(sessionCardUrl(sessionId, design, format), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal,
    })
    if (!response.ok) throw new Error(`Card request failed (${response.status})`)
    return response.blob()
}
