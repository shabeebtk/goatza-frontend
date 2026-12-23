"use client"

/**
 * What the player's plan says about the diary's Pro pieces.
 *
 * The same reading every gated screen does: the entitlements decide, and while
 * they are still loading (or failed) nothing is locked, because the server has
 * the last word anyway and its refusal opens the same upgrade sheet.
 */

import { useCallback } from "react"

import { featureOf, useEntitlements } from "@/features/plans/hooks/usePlans"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"

export const MATCH_FEATURES = {
    photos: {
        key: "person.match_photos",
        name: "Match photos",
        message: "Add more photos to each match with Pro.",
    },
    video: {
        key: "person.match_video_link",
        name: "Match video link",
        message: "Add a video link to your matches with Pro.",
    },
    goals: {
        key: "person.match_goal_details",
        name: "Goal details",
        message: "Say how you scored each goal with Pro.",
    },
    cards: {
        key: "person.match_card_designs",
        name: "Match share card designs",
        message: "Unlock more card designs with Pro.",
    },
    report: {
        key: "person.match_report",
        name: "Season report",
        message: "Get your season report with Pro.",
    },
    /** Free keeps Ultimate. The sheet reads what is locked from the card's own `designs`. */
    playerCards: {
        key: "person.player_card_designs",
        name: "Player card designs",
        message: "Unlock every player card design with Pro.",
    },
} as const

export type MatchFeature = keyof typeof MATCH_FEATURES

/** What every account gets while the entitlements are unknown (the catalog's default). */
const DEFAULT_PHOTO_LIMIT = 5
/** The server's own ceiling, whatever the plan (`rules.MAX_PHOTOS`). */
const MAX_PHOTOS = 10

export function useMatchFeatures() {
    const { data: entitlements } = useEntitlements()
    const userId = useAuthStore((s) => s.user?.id ?? "")

    const openUpgrade = useCallback(
        (which: MatchFeature) => {
            const feature = MATCH_FEATURES[which]
            openUpgradeForKey(feature.key, entitlements, {
                name: feature.name,
                message: feature.message,
                account: { type: "person", id: userId },
            })
        },
        [entitlements, userId]
    )

    const of = (which: MatchFeature) => {
        const feature = featureOf(entitlements, MATCH_FEATURES[which].key)
        return {
            name: MATCH_FEATURES[which].name,
            locked: feature !== undefined && feature.kind === "switch" && !feature.enabled,
            message: feature?.message || MATCH_FEATURES[which].message,
            /** Only when there is a bigger plan to sell. */
            canUpgrade: Boolean(entitlements?.plans_live && feature?.upgrade),
        }
    }

    const photos = featureOf(entitlements, MATCH_FEATURES.photos.key)

    return {
        of,
        openUpgrade,
        photoLimit: Math.min(
            MAX_PHOTOS,
            photos === undefined ? DEFAULT_PHOTO_LIMIT : (photos.limit ?? MAX_PHOTOS)
        ),
    }
}

export type MatchFeatures = ReturnType<typeof useMatchFeatures>
