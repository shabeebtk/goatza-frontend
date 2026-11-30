"use client"

import { formatCredits } from "@/features/plans/credits/credits"
import { useWallet } from "@/features/plans/credits/hooks/useCredits"
import { SettingsRow } from "@/features/settings/components/SettingsMenu/SettingsMenu"
import { useAuthStore } from "@/store/auth.store"

import { PERSON_ACCOUNT, billingHref, creditsHref, orgAccount } from "../../billing"
import { useEntitlements } from "../../hooks/usePlans"
import type { PlanAudience } from "../../types"

/**
 * The settings row that leads to Billing, with the plan's name under it, and
 * under it the "Credits" row, while credits are open.
 *
 * The plan row is always there (Billing must be reachable even when the plan
 * read fails); the plan's name shows only once the CURRENT actor's entitlements
 * are this account's. The credits row reads the account's wallet and is simply
 * absent until it says credits are open (or when it fails). Settings never shows
 * an error over the name of a plan.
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
  const account =
    audience === "organization" && accountId ? orgAccount(accountId) : PERSON_ACCOUNT
  const signedIn = useAuthStore((s) => s.isAuthenticated)
  const { data: wallet } = useWallet(account, { enabled: signedIn })

  return (
    <>
      <SettingsRow
        href={billingHref(account)}
        icon="mdi:star-circle-outline"
        label={label}
        description={isThisAccount ? data.plan.name : undefined}
      />
      {wallet?.credits_open && (
        <SettingsRow
          href={creditsHref(account)}
          icon="mdi:circle-multiple-outline"
          label="Credits"
          description={`${formatCredits(wallet.balance)} credits`}
        />
      )}
    </>
  )
}
