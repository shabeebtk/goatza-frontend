/**
 * Badges: the contract with the backend (/badges/, and `new_badges` on the
 * training session answers).
 *
 * Every payload is parsed here. A tier is a plain string on purpose: the
 * server knows bronze / silver / gold today, and a value added there must
 * never break parsing here (`asTier` turns anything else into null for the
 * medal). Area and icon are data too.
 *
 * Badges are earned on the server only (after sessions and matches, and in a
 * nightly catch-up) and are never taken away.
 */

import { z } from "zod"

export const TIERS = ["bronze", "silver", "gold"] as const
export type Tier = (typeof TIERS)[number]

export const TIER_LABELS: Record<Tier, string> = {
    bronze: "Bronze",
    silver: "Silver",
    gold: "Gold",
}

/** A known tier, or null (unknown strings draw as not earned, never throw). */
export const asTier = (value: string | null | undefined): Tier | null =>
    value && (TIERS as readonly string[]).includes(value) ? (value as Tier) : null

/** "Bronze", or the server's own word capitalised for a tier we don't know yet. */
export const tierLabel = (value: string | null | undefined): string => {
    const tier = asTier(value)
    if (tier) return TIER_LABELS[tier]
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : ""
}

const str = z.string()
const tierString = z.string()

export const badgeTierSchema = z.object({
    tier: tierString,
    threshold: z.number(),
    earned_at: z.string().nullable().catch(null),
})
export type BadgeTier = z.infer<typeof badgeTierSchema>

export const badgeViewSchema = z.object({
    key: str,
    name: str,
    description: z.string().catch(""),
    icon: z.string().catch("mdi:medal"),
    area: z.string().catch("training"),
    unit: z.string().catch(""),
    unit_singular: z.string().catch(""),
    tiers: z.array(badgeTierSchema).catch([]),
    tier: tierString.nullable().catch(null),
    earned_at: z.string().nullable().catch(null),
    value: z.number().catch(0),
    next: z
        .object({ tier: tierString, threshold: z.number() })
        .nullable()
        .catch(null),
    progress: z.number().catch(0),
    new: z.boolean().catch(false),
})
export type BadgeView = z.infer<typeof badgeViewSchema>

export const badgeAreaSchema = z.object({ key: str, label: str })
export type BadgeArea = z.infer<typeof badgeAreaSchema>

export const myBadgesSchema = z.object({
    show_on_profile: z.boolean().catch(true),
    earned: z.number().catch(0),
    total: z.number().catch(0),
    areas: z.array(badgeAreaSchema).catch([]),
    badges: z.array(badgeViewSchema),
})
export type MyBadges = z.infer<typeof myBadgesSchema>

/** One badge a session save (or a PATCH) just earned, at the highest tier reached. */
export const newBadgeSchema = z.object({
    key: str,
    name: str,
    description: z.string().catch(""),
    icon: z.string().catch("mdi:medal"),
    area: z.string().catch("training"),
    tier: tierString,
    threshold: z.number().catch(0),
    unit: z.string().catch(""),
    unit_singular: z.string().catch(""),
})
export type NewBadge = z.infer<typeof newBadgeSchema>

export const badgeSettingsSchema = z.object({
    show_on_profile: z.boolean(),
})
export type BadgeSettings = z.infer<typeof badgeSettingsSchema>

export const seenSchema = z.object({ seen: z.number().catch(0) })

export const earnedBadgeSchema = z.object({
    key: str,
    name: str,
    description: z.string().catch(""),
    icon: z.string().catch("mdi:medal"),
    area: z.string().catch("training"),
    tier: tierString,
    earned_at: z.string().nullable().catch(null),
})
export type EarnedBadge = z.infer<typeof earnedBadgeSchema>

export const userBadgesSchema = z.object({
    username: str,
    is_owner: z.boolean().catch(false),
    shown: z.boolean().catch(true),
    earned: z.number().catch(0),
    badges: z.array(earnedBadgeSchema).catch([]),
})
export type UserBadges = z.infer<typeof userBadgesSchema>

// ---------------------------------------------------------------------------
// Challenges: Goatza's goals with dates (/badges/challenges)
// ---------------------------------------------------------------------------

/** A "YYYY-MM-DD" day, on the player's own calendar (the server's training timezone). */
const day = z.string()

/** The challenge's reward: its badge at the top (and only) tier. */
export const challengeBadgeSchema = z.object({
    key: str,
    name: str,
    icon: z.string().catch("mdi:medal"),
    tier: tierString.nullable().catch(null),
})
export type ChallengeBadge = z.infer<typeof challengeBadgeSchema>

/**
 * One challenge as the player sees it. `days_left` while it runs (0 on the
 * last day), else null; `starts_in_days` before it starts, else null.
 * `value`, `joined_at` and `completed_at` only once joined.
 */
export const challengeViewSchema = z.object({
    id: str,
    slug: str,
    name: str,
    description: z.string().catch(""),
    icon: z.string().catch("mdi:flag-checkered"),
    starts_on: day,
    ends_on: day,
    days_left: z.number().nullable().catch(null),
    starts_in_days: z.number().nullable().catch(null),
    target: z.number(),
    unit: z.string().catch(""),
    unit_singular: z.string().catch(""),
    participants: z.number().catch(0),
    joined: z.boolean().catch(false),
    joined_at: z.string().nullable().catch(null),
    value: z.number().nullable().catch(null),
    completed_at: z.string().nullable().catch(null),
    badge: challengeBadgeSchema.nullable().catch(null),
})
export type ChallengeView = z.infer<typeof challengeViewSchema>

/** GET /badges/challenges: running, starting within 30 days, and ended ones the player joined. */
export const challengesListSchema = z.object({
    active: z.array(challengeViewSchema).catch([]),
    upcoming: z.array(challengeViewSchema).catch([]),
    past: z.array(challengeViewSchema).catch([]),
})
export type ChallengesList = z.infer<typeof challengesListSchema>

/** POST …/join. Joining past the target completes it at once: its badge is in `new_badges`. */
export const challengeJoinedSchema = z.object({
    challenge: challengeViewSchema,
    new_badges: z.array(newBadgeSchema).catch([]),
})
export type ChallengeJoined = z.infer<typeof challengeJoinedSchema>

/** POST …/leave. */
export const challengeLeftSchema = z.object({
    challenge: challengeViewSchema,
})
export type ChallengeLeft = z.infer<typeof challengeLeftSchema>

/** One row of a session save's (or a PATCH's) `challenges`: the joined, running ones. */
export const sessionChallengeSchema = z.object({
    id: str,
    slug: str,
    name: str,
    icon: z.string().catch("mdi:flag-checkered"),
    value: z.number().catch(0),
    target: z.number(),
    unit: z.string().catch(""),
    unit_singular: z.string().catch(""),
    ends_on: day.catch(""),
    completed: z.boolean().catch(false),
    completed_now: z.boolean().catch(false),
})
export type SessionChallenge = z.infer<typeof sessionChallengeSchema>
