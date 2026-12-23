/**
 * GET /card/player?season=YYYY&sport_id=&milestone=<id>&format=post|story&design=…
 *
 * The player card as a share image: five looks (PlayerCards.tsx). Owner only,
 * like /card/season: serveCard forwards the caller's bearer and the API
 * answers with their own card or nothing. A look the plan doesn't include is
 * drawn as Ultimate, and Milestone without a milestone is Ultimate too. The
 * photo is fetched first (cardPhoto.ts): the renderer can't draw a WebP.
 */

import type { NextRequest } from "next/server"

import { drawablePhoto } from "@/features/matchDiary/card/cardPhoto"
import { PlayerCard, resolvePlayerDesign } from "@/features/matchDiary/card/PlayerCards"
import { serveCard } from "@/features/matchDiary/card/serveCard"
import { playerCardSchema } from "@/features/matchDiary/types"

export const runtime = "nodejs"

/**
 * Where the QR codes point and what the card prints: the site's own origin,
 * else the request's. Absolute either way: a camera has nothing to resolve a
 * path against.
 */
function cardOrigin(requestUrl: string): string {
    const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "")
    return configured || new URL(requestUrl).origin
}

export async function GET(request: NextRequest) {
    const asked = new URL(request.url).searchParams
    const params = new URLSearchParams()
    for (const name of ["season", "sport_id", "milestone"]) {
        const value = asked.get(name)
        if (value) params.set(name, value)
    }
    const origin = cardOrigin(request.url)
    return serveCard(request, {
        tag: "card/player",
        path: `/matches/card/player?${params}`,
        schema: playerCardSchema,
        pickDesign: (design, allowed, card) => resolvePlayerDesign(design, allowed, card),
        prepare: async (card) => ({
            ...card,
            player: { ...card.player, photo_url: await drawablePhoto(card.player.photo_url, { tag: "card/player" }) },
        }),
        draw: (card, look) => <PlayerCard card={card} look={look} origin={origin} />,
    })
}
