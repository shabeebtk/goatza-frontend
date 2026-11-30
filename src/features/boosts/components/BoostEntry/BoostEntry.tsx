"use client"

/**
 * An entry point to boosting one target: "Boost" (opens the sheet), or, while
 * it runs, "Boosted · N days left" linking to its results. Renders NOTHING
 * unless boosts are open, the viewer may boost (`canManage`: a person for
 * their own; billing.manage for a club), and the server says the target may be
 * boosted or has an active boost of this account. Quiet on any failure.
 *
 * Two looks: `button` (beside a trial's organiser actions) and `row` (a 44px
 * row on the page hub and your own profile).
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import type { BillingAccount } from "@/features/plans/types"

import { boostResultsHref, boostedLabel } from "../../boosts"
import { useBoostEntryState } from "../../hooks/useBoosts"
import { openBoostSheet } from "../../store/boostSheet.store"
import type { BoostTargetPreview, BoostTargetType } from "../../types"
import styles from "./BoostEntry.module.css"

type Props = {
  targetType: BoostTargetType
  targetId: string
  account: BillingAccount
  preview: BoostTargetPreview
  canManage: boolean
  /** "Boost", "Boost your page", "Boost profile". */
  label: string
  variant?: "button" | "row"
  /** A row's second line. */
  description?: string
}

export default function BoostEntry({
  targetType,
  targetId,
  account,
  preview,
  canManage,
  label,
  variant = "button",
  description,
}: Props) {
  const entry = useBoostEntryState(account, targetType, targetId, canManage)
  if (entry.state === "hidden") return null

  if (entry.state === "boosted") {
    const active = entry.boost
    const href = boostResultsHref(account, active.id)
    return variant === "row" ? (
      <Link href={href} className={styles.row}>
        <span className={styles.rowIcon} aria-hidden="true">
          <Icon icon="mdi:rocket-launch" width={20} height={20} />
        </span>
        <span className={styles.rowText}>
          <span className={styles.rowLabel}>{boostedLabel(active)}</span>
          <span className={styles.rowDescription}>See results</span>
        </span>
        <Icon icon="mdi:chevron-right" width={20} height={20} aria-hidden="true" />
      </Link>
    ) : (
      <Link href={href} className={`${styles.button} ${styles.buttonBoosted}`}>
        <Icon icon="mdi:rocket-launch" width={16} height={16} aria-hidden="true" />
        {boostedLabel(active)}
      </Link>
    )
  }

  const start = () =>
    openBoostSheet({ targetType, targetId, account, preview })

  return variant === "row" ? (
    <button type="button" className={styles.row} onClick={start}>
      <span className={styles.rowIcon} aria-hidden="true">
        <Icon icon="mdi:rocket-launch-outline" width={20} height={20} />
      </span>
      <span className={styles.rowText}>
        <span className={styles.rowLabel}>{label}</span>
        {description && <span className={styles.rowDescription}>{description}</span>}
      </span>
      <Icon icon="mdi:chevron-right" width={20} height={20} aria-hidden="true" />
    </button>
  ) : (
    <button type="button" className={styles.button} onClick={start}>
      <Icon icon="mdi:rocket-launch-outline" width={16} height={16} aria-hidden="true" />
      {label}
    </button>
  )
}
