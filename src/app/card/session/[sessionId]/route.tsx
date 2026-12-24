/**
 * GET /card/session/<sessionId>?design=classic|pitch|bold|minimal&format=post|story
 *
 * A training session as a share image: post 1080×1350 (the default), story
 * 1080×1920.
 *
 * NOT under `/api/`: that prefix is rewritten wholesale to Django by
 * `vercel.json`, so a route handler there is dead in production while working
 * in `next dev`. Same reason the profile card and the trial pass live at `/card/`.
 *
 * `nodejs`, not `edge`: three font files plus the layout sit close to the edge
 * bundle limit.
 *
 * OWNER ONLY. A session is personal, so this route never fetches it by id on
 * its own: it FORWARDS the caller's bearer token to
 * `/training/sessions/<id>/card` and lets the API's owner rule decide.
 * Anything that is not a 200 becomes the same plain 404, so an id this caller
 * may not see is never confirmed to exist.
 *
 * A browser sends no Authorization header on an `<img src>`, so the share
 * sheet fetches this URL with the token and shows the blob (TrainingShareSheet).
 *
 * The design: one the API's `designs.allowed` does not list (a Pro design for
 * a free player, or a word nobody knows) renders classic. The API is the rule;
 * the sheet's ProBadge is only a hint.
 *
 * NO CACHING, on every answer. A shared CDN entry for a personal,
 * authenticated image is how one player ends up looking at another's session.
 */

import { ImageResponse } from "next/og"
import type { NextRequest } from "next/server"

import { drawablePhoto } from "@/features/matchDiary/card/cardPhoto"
import { cardFonts } from "@/features/profile/utils/shareCard/fonts"
import { RETRY_AFTER_SECONDS, allowRender, clientKey } from "@/features/profile/utils/shareCard/rateLimit"
import SessionCard, {
    SESSION_CARD_SIZES,
    resolveDesign,
    type SessionCardFormat,
} from "@/features/training/utils/SessionCard"
import { cardSchema, type SessionCardData } from "@/features/training/types"
import { serverApiBase } from "@/shared/services/serverApiBase"

export const runtime = "nodejs"

function notFound() {
    return new Response("Not found", {
        status: 404,
        headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    })
}

/** The caller's own token, forwarded: the access token lives in memory, there is no cookie. */
function bearer(request: NextRequest): string | null {
    const header = request.headers.get("authorization") ?? ""
    return header.toLowerCase().startsWith("bearer ") ? header : null
}

/**
 * The card's data, or null for every kind of "no". The caller answers all of
 * them with the same 404, so the reason is logged here (status or error
 * message, never the token): that 404 is all the share sheet ever sees, and
 * "Couldn't make the image" once hid a server that could not build the API
 * URL at all (see serverApiBase).
 */
async function loadCard(sessionId: string, authorization: string): Promise<SessionCardData | null> {
    // serverApiBase, never NEXT_PUBLIC_API_URL as is: in production that is
    // "/api", and a relative URL is not a URL on the server.
    const base = serverApiBase()
    if (!base) {
        console.error(
            "[card/session] No API base URL. Set API_ORIGIN (preferred) or NEXT_PUBLIC_SITE_URL."
        )
        return null
    }
    try {
        const response = await fetch(`${base}/training/sessions/${encodeURIComponent(sessionId)}/card`, {
            headers: { Authorization: authorization, "X-Actor-Type": "user" },
            cache: "no-store",
        })
        if (response.status !== 200) {
            console.error(`[card/session] API answered ${response.status} for session ${sessionId}`)
            return null
        }
        const payload = await response.json()
        const parsed = cardSchema.safeParse(payload?.data ?? payload)
        if (!parsed.success) {
            console.error(
                `[card/session] Unexpected card payload for session ${sessionId}: ${parsed.error.message}`
            )
            return null
        }
        return parsed.data
    } catch (error) {
        // A backend that is down has nothing to render either.
        console.error(
            `[card/session] Fetch failed for session ${sessionId}: ${error instanceof Error ? error.message : String(error)}`
        )
        return null
    }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) {
    const { sessionId } = await params

    if (!allowRender(clientKey(request.headers))) {
        return new Response("Too many requests", {
            status: 429,
            headers: {
                "Content-Type": "text/plain",
                "Retry-After": String(RETRY_AFTER_SECONDS),
                "Cache-Control": "no-store",
            },
        })
    }

    const authorization = bearer(request)
    if (!authorization) return notFound()

    const loaded = await loadCard(sessionId, authorization)
    if (!loaded) return notFound()
    // Fetched before the render: Satori can't draw a WebP (cardPhoto.ts).
    const card = {
        ...loaded,
        user: { ...loaded.user, photo_url: await drawablePhoto(loaded.user.photo_url, { tag: "card/session" }) },
    }

    const search = new URL(request.url).searchParams
    const format: SessionCardFormat = search.get("format") === "story" ? "story" : "post"
    const design = resolveDesign(search.get("design"), card.designs.allowed)
    const { width, height } = SESSION_CARD_SIZES[format]

    const response = new ImageResponse(<SessionCard card={card} design={design} format={format} />, {
        width,
        height,
        fonts: await cardFonts(),
    })
    response.headers.set("Cache-Control", "private, no-store")
    return response
}
