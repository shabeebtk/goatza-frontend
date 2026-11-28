"use client"

import { SettingsRow } from "@/features/settings/components/SettingsMenu/SettingsMenu"

import { PERSON_ACCOUNT, billingHref, orgAccount } from "../../billing"
import { useEntitlements } from "../../hooks/usePlans"
import type { PlanAudience } from "../../types"

/**
 * The settings row that leads to Billing, with the plan's name under it.
 *
 * The row is always there (Billing must be reachable even when the plan read
 * fails); the plan's name shows only once the CURRENT actor's entitlements are
 * this account's. Settings never shows an error over the name of a plan.
 */
export default function PlanSettingsRow({
  audience,
  accountId,
  label,
}: {
  audience: PlanAudience
  /** The org this row is for; a person's row is always the signed-in person's. */
  accountId?: string
  label: string
}) {
  const { data } = useEntitlements()

  const isThisAccount =
    !!data &&
    data.account.type === audience &&
    (!accountId || data.account.id === accountId)
  const href = billingHref(
    audience === "organization" && accountId ? orgAccount(accountId) : PERSON_ACCOUNT
  )

  return (
    <SettingsRow
      href={href}
      icon="mdi:star-circle-outline"
      label={label}
      description={isThisAccount ? data.plan.name : undefined}
    />
  )
}
