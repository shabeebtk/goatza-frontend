"use client"

import { PERSON_ACCOUNT } from "@/features/plans/billing"
import { SettingsRow } from "@/features/settings/components/SettingsMenu/SettingsMenu"
import { useAuthStore } from "@/store/auth.store"

import { boostsHref } from "../../boosts"
import { useBoostAvailability } from "../../hooks/useBoosts"

/** Settings → "Boosts" (the person's), only while boosts are open. Quiet on failure. */
export default function BoostsSettingsRow() {
  const signedIn = useAuthStore((s) => s.isAuthenticated)
  const { data } = useBoostAvailability(PERSON_ACCOUNT, { enabled: signedIn })
  if (!data?.boosts_open) return null
  return (
    <SettingsRow
      href={boostsHref(PERSON_ACCOUNT)}
      icon="mdi:rocket-launch-outline"
      label="Boosts"
      description="What you've boosted and how it did"
    />
  )
}
