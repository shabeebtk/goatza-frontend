/**
 * The words and numbers every badge surface prints. Pure, so the tests pin
 * them: the progress line, the ladder, the tier counts, the earned date and
 * the "next" line.
 */

import { asTier, tierLabel, TIERS, type BadgeView, type Tier } from "./types"

const countFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })

/** "1,250": thousands separators, whole numbers. */
export const formatCount = (value: number): string => countFormat.format(value)

/** The badge's unit for `n`: "1 session", "2 sessions". */
export const unitFor = (n: number, unit: string, unitSingular: string): string =>
    n === 1 ? unitSingular || unit : unit || unitSingular

/** "42 / 50 sessions" towards the next tier, or "All tiers earned". */
export const progressLine = (
    badge: Pick<BadgeView, "value" | "next" | "unit" | "unit_singular">,
): string => {
    if (!badge.next) return "All tiers earned"
    const threshold = badge.next.threshold
    const unit = unitFor(threshold, badge.unit, badge.unit_singular)
    return `${formatCount(badge.value)} / ${formatCount(threshold)}${unit ? ` ${unit}` : ""}`
}

/** "50 sessions": a tier's threshold with its unit. */
export const thresholdLine = (threshold: number, unit: string, unitSingular: string): string => {
    const word = unitFor(threshold, unit, unitSingular)
    return `${formatCount(threshold)}${word ? ` ${word}` : ""}`
}

/** The tier word, or "Not earned yet". */
export const tierWord = (tier: string | null | undefined): string => (tier ? tierLabel(tier) : "Not earned yet")

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "12 Mar 2026" for an ISO instant, on the phone's calendar. "" when unreadable. */
export const formatEarnedDate = (iso: string | null | undefined): string => {
    if (!iso) return ""
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ""
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

export type LadderStep = {
    tier: string
    threshold: number
    /** "50 sessions". */
    target: string
    earnedAt: string | null
    /** "Earned 12 Mar 2026" or "8 sessions to go". */
    status: string
}

/** The sheet's three steps: each tier's threshold, and earned or how far to go. */
export const ladder = (
    badge: Pick<BadgeView, "tiers" | "value" | "unit" | "unit_singular">,
): LadderStep[] =>
    badge.tiers.map((step) => {
        const remaining = Math.max(0, step.threshold - badge.value)
        const earnedOn = formatEarnedDate(step.earned_at)
        let status: string
        if (step.earned_at) status = earnedOn ? `Earned ${earnedOn}` : "Earned"
        else status = `${thresholdLine(remaining, badge.unit, badge.unit_singular)} to go`
        return {
            tier: step.tier,
            threshold: step.threshold,
            target: thresholdLine(step.threshold, badge.unit, badge.unit_singular),
            earnedAt: step.earned_at,
            status,
        }
    })

export type TierCounts = Record<Tier, number>

/** How many badges sit at each tier (an unknown tier counts nowhere). */
export const tierCounts = (badges: Pick<BadgeView, "tier">[]): TierCounts => {
    const counts: TierCounts = { bronze: 0, silver: 0, gold: 0 }
    for (const badge of badges) {
        const tier = asTier(badge.tier)
        if (tier) counts[tier] += 1
    }
    return counts
}

/** Gold first: "2 Gold · 3 Silver · 1 Bronze". */
export const TIERS_HIGH_FIRST: Tier[] = [...TIERS].reverse()

export const tierCountsLine = (counts: TierCounts): string =>
    TIERS_HIGH_FIRST.map((tier) => `${counts[tier]} ${tierLabel(tier)}`).join(" · ")

/**
 * The closest next tier: the badge with the highest progress still below 1
 * (ties: the page's order). Null when every badge has every tier.
 */
export const closestNext = <T extends Pick<BadgeView, "progress" | "next">>(badges: T[]): T | null => {
    let best: T | null = null
    for (const badge of badges) {
        if (!badge.next || badge.progress >= 1) continue
        if (!best || badge.progress > best.progress) best = badge
    }
    return best
}

/** The edit toast: "Badge earned: Committed · Silver", "+2 more" when several. */
export const badgeToastTitle = (badges: { name: string; tier: string }[]): string => {
    if (badges.length === 0) return ""
    const [first] = badges
    const more = badges.length > 1 ? ` +${badges.length - 1} more` : ""
    return `Badge earned: ${first.name} · ${tierLabel(first.tier)}${more}`
}

/** "Next: Committed · Silver, 42 / 50 sessions". */
export const nextLine = (
    badge: Pick<BadgeView, "name" | "value" | "next" | "unit" | "unit_singular">,
): string => {
    if (!badge.next) return ""
    return `Next: ${badge.name} · ${tierLabel(badge.next.tier)}, ${progressLine(badge)}`
}
