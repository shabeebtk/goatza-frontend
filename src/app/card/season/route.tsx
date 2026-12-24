/**
 * GET /card/season?season=YYYY&sport_id=&format=post|story&design=…&mark=0
 *
 * A season as a share image. See /card/match/[matchId] and serveCard.
 */

import type { NextRequest } from "next/server"

import { drawablePhoto } from "@/features/matchDiary/card/cardPhoto"
import { SeasonCard } from "@/features/matchDiary/card/MatchCards"
import { serveCard } from "@/features/matchDiary/card/serveCard"
import { seasonCardSchema } from "@/features/matchDiary/types"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
    const asked = new URL(request.url).searchParams
    const params = new URLSearchParams()
    for (const name of ["season", "sport_id"]) {
        const value = asked.get(name)
        if (value) params.set(name, value)
    }
    return serveCard(request, {
        tag: "card/season",
        path: `/matches/card/season?${params}`,
        schema: seasonCardSchema,
        prepare: async (card) => ({
            ...card,
            player: { ...card.player, photo_url: await drawablePhoto(card.player.photo_url, { tag: "card/season" }) },
        }),
        draw: (card, look) => <SeasonCard card={card} look={look} />,
    })
}
