/**
 * What the player card's share sheet offers, from the card's own payload: the
 * rules with no React in them. The drawing is PlayerCards.tsx (server only);
 * this is the sheet's half, so it never imports that.
 */

import { formatMatchDayShort } from "../matchDates"
import {
    PLAYER_CARD_DESIGNS,
    type PlayerCardData,
    type PlayerCardDesign,
    type PlayerCardMilestone,
} from "../types"

export const PLAYER_DESIGN_LABELS: Record<PlayerCardDesign, string> = {
    ultimate: "Ultimate",
    black: "Goatza Black",
    milestone: "Milestone",
    scout: "Scout sheet",
    retro: "Retro sticker",
}

/** Why a look can't be made yet, said under the looks. */
export const PLAYER_DESIGN_HINTS = {
    matches: "Log a match to make this card",
    milestones: "Score a hat-trick, win player of the match or earn a badge to unlock this card",
} as const

export type PlayerDesignGap = keyof typeof PLAYER_DESIGN_HINTS

export type PlayerDesignOption = {
    key: PlayerCardDesign
    label: string
    /** Nothing to draw it from yet: Ultimate and Black need a match, Milestone a moment. */
    gap: PlayerDesignGap | null
    /** The plan doesn't include it: the badge, and a tap opens the plans. */
    locked: boolean
}

type CardFacts = Pick<PlayerCardData, "totals" | "milestones" | "designs">

/**
 * Every look, in the sheet's order. Without the payload (still loading, or the
 * read failed) nothing is missing and nothing is locked: the route decides,
 * as every plan check on the client does while it can't know.
 */
export function playerDesignOptions(card: CardFacts | undefined): PlayerDesignOption[] {
    return PLAYER_CARD_DESIGNS.map((key) => {
        let gap: PlayerDesignGap | null = null
        if (card && (key === "ultimate" || key === "black") && card.totals.matches === 0) gap = "matches"
        if (card && key === "milestone" && card.milestones.length === 0) gap = "milestones"
        return {
            key,
            label: PLAYER_DESIGN_LABELS[key],
            gap,
            locked: card !== undefined && !card.designs.allowed.includes(key),
        }
    })
}

export const canPickDesign = (option: PlayerDesignOption): boolean => option.gap === null && !option.locked

/**
 * The look the sheet opens on: the first one that can be made and that the plan
 * includes. Null when there is none (a Free player with no match yet: Ultimate
 * needs a match and the rest are Pro), and the sheet then says so instead of
 * drawing.
 */
export function firstPickableDesign(options: PlayerDesignOption[]): PlayerCardDesign | null {
    return options.find(canPickDesign)?.key ?? null
}

const capitalise = (word: string) => (word ? word[0].toUpperCase() + word.slice(1) : word)

/** A moment as its chip says it: "Hat-trick · vs Wayanad Youth · 23 Sep", "Badge · Playmaker · Silver". */
export function momentLabel(milestone: PlayerCardMilestone): string {
    if (milestone.kind === "badge") {
        return ["Badge", milestone.badge?.name || milestone.title, milestone.badge ? capitalise(milestone.badge.tier) : ""]
            .filter(Boolean)
            .join(" · ")
    }
    const opponent = milestone.match?.opponent_name
    return [
        milestone.kind === "hat_trick" ? "Hat-trick" : "Player of the match",
        opponent ? `vs ${opponent}` : "",
        formatMatchDayShort(milestone.date),
    ]
        .filter(Boolean)
        .join(" · ")
}
