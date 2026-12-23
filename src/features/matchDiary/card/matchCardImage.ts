/**
 * Fetching a match, season or player share image. The routes read the caller's bearer
 * token, which an `<img src>` doesn't send, so the image is fetched here and
 * shown as a blob. The token is made fresh first: an expired one comes back as
 * the same 404 as "not yours".
 */

import { ensureFreshToken } from "@/core/auth/refreshManager"

import type { MatchShareTarget } from "../store/matchShare.store"

export type CardFormat = "post" | "story"

export type CardLook = { design: string; format: CardFormat; mark: boolean }

export const matchCardUrl = (target: MatchShareTarget, look: CardLook): string => {
    const params = new URLSearchParams({ design: look.design, format: look.format })
    // The mark is on unless the player turned it off; the route checks the plan.
    if (!look.mark) params.set("mark", "0")
    if (target.kind === "match") {
        return `/card/match/${encodeURIComponent(target.matchId)}?${params}`
    }
    params.set("season", String(target.season))
    if (target.sportId) params.set("sport_id", target.sportId)
    if (target.kind === "player") {
        if (target.milestone) params.set("milestone", target.milestone)
        return `/card/player?${params}`
    }
    return `/card/season?${params}`
}

/** The saved file's name. A player card names its design: one season, five looks. */
export const matchCardFileName = (target: MatchShareTarget, design?: string): string => {
    if (target.kind === "match") return `goatza-match-${target.date}.png`
    if (target.kind === "player") return `goatza-player-card-${target.season}-${design ?? "ultimate"}.png`
    return `goatza-season-${target.season}.png`
}

export async function fetchMatchCardBlob(
    target: MatchShareTarget,
    look: CardLook,
    signal?: AbortSignal
): Promise<Blob> {
    const token = await ensureFreshToken()
    const response = await fetch(matchCardUrl(target, look), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal,
    })
    if (!response.ok) throw new Error(`Card request failed (${response.status})`)
    return response.blob()
}
