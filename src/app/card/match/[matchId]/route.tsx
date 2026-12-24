/**
 * GET /card/match/<matchId>?format=post|story&design=classic|pitch|bold|minimal&mark=0
 *
 * A played match as a share image. Not under `/api/`, which vercel.json rewrites
 * to Django. `nodejs`, not `edge`: three font files sit close to the edge limit.
 * The rules are serveCard's.
 */

import type { NextRequest } from "next/server"

import { drawablePhoto } from "@/features/matchDiary/card/cardPhoto"
import { MatchCard } from "@/features/matchDiary/card/MatchCards"
import { serveCard } from "@/features/matchDiary/card/serveCard"
import { matchCardSchema } from "@/features/matchDiary/types"

export const runtime = "nodejs"

export async function GET(request: NextRequest, { params }: { params: Promise<{ matchId: string }> }) {
    const { matchId } = await params
    return serveCard(request, {
        tag: "card/match",
        path: `/matches/${encodeURIComponent(matchId)}/card`,
        schema: matchCardSchema,
        prepare: async (card) => ({
            ...card,
            player: { ...card.player, photo_url: await drawablePhoto(card.player.photo_url, { tag: "card/match" }) },
        }),
        draw: (card, look) => <MatchCard card={card} look={look} />,
    })
}
