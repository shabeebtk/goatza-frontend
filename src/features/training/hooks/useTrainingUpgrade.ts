"use client"

/**
 * Opening the upgrade sheet for a training feature the client already knows
 * is out of reach (a locked drill, the routine limit, older history, a card
 * design). No request is made: the sheet reads the person's entitlements, and
 * falls back to these words when the feature isn't in them yet.
 */

import { useCallback } from "react"

import { useEntitlements } from "@/features/plans/hooks/usePlans"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"

export const TRAINING_UPGRADES = {
    routines: {
        key: "person.training_routines",
        name: "Custom training routines",
        message: "Make more routines with Pro.",
    },
    library: {
        // Pro drills, Goatza's Pro routines and Pro programs: one switch.
        key: "person.training_pro_library",
        name: "Pro drills, routines & programs",
        message: "Unlock every Pro drill, Goatza routine and program with Pro.",
    },
    history: {
        key: "person.training_history_days",
        name: "Training history",
        message: "See your full training history with Pro.",
    },
    cards: {
        key: "person.training_card_designs",
        name: "Training share card designs",
        message: "Unlock 3 more card designs with Pro.",
    },
} as const

export type TrainingUpgrade = keyof typeof TRAINING_UPGRADES

export function useTrainingUpgrade() {
    // Entitlements are the PERSON's: training is asked as the person.
    const { data: entitlements } = useEntitlements()
    const userId = useAuthStore((s) => s.user?.id ?? "")

    return useCallback(
        (which: TrainingUpgrade) => {
            const upgrade = TRAINING_UPGRADES[which]
            openUpgradeForKey(upgrade.key, entitlements, {
                name: upgrade.name,
                message: upgrade.message,
                account: { type: "person", id: userId },
            })
        },
        [entitlements, userId]
    )
}
