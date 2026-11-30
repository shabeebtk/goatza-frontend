"use client"

import { useEntitlements } from "@/features/plans/hooks/usePlans"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"

import { SCOUT_TOOLS_FEATURE } from "../types"

/**
 * Opens the upgrade sheet for person.scout_tools: the entitlements' own feature
 * and sentence when they have arrived, a plain sentence of ours before that.
 * Never a number or a price.
 */
export function useScoutUpgrade(): () => void {
  const { data: entitlements } = useEntitlements()
  const userId = useAuthStore((s) => s.user?.id ?? "")

  return () =>
    openUpgradeForKey(SCOUT_TOOLS_FEATURE, entitlements, {
      name: "Scout tools",
      message: "More lists, notes, ratings, tags, compare and printable reports come with Pro.",
      account: { type: "person", id: userId },
    })
}
