"use client"

/**
 * Is there room for one more routine? The same rules wherever a routine is
 * made: New on the home, Duplicate, Save to my routines. Over the plan's
 * limit (and under the hard ceiling) opens the upgrade sheet; at the ceiling
 * it says so. The server decides in the end (plan_limit / routine_limit).
 */

import { useCallback } from "react"

import { useToast } from "@/shared/components/ui/Toast/Toast"

import { useTrainingCatalog } from "./useTraining"
import { useTrainingUpgrade } from "./useTrainingUpgrade"

export function useRoutineRoom(): () => boolean {
    const { data: catalog } = useTrainingCatalog()
    const upgrade = useTrainingUpgrade()
    const { show } = useToast()
    const limits = catalog?.limits.routines

    return useCallback(() => {
        if (!limits) return true
        if (limits.limit !== null && limits.used >= limits.limit && limits.limit < limits.ceiling) {
            upgrade("routines")
            return false
        }
        if (limits.used >= limits.ceiling) {
            show({ title: `You can have up to ${limits.ceiling} routines.`, variant: "info" })
            return false
        }
        return true
    }, [limits, upgrade, show])
}
