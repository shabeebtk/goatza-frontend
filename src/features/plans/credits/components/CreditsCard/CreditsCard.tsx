"use client"

/**
 * Billing's "Credits" card, under the plan card: the balance, what expires
 * soon, and "Open wallet". Only while `credits_open` is on. Reads the same
 * wallet query the wallet does, and says nothing at all when it fails: Billing
 * must never show an error over credits.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import { creditsHref } from "../../../billing"
import type { BillingAccount } from "../../../types"
import { expiringLine, formatCredits } from "../../credits"
import { useWallet } from "../../hooks/useCredits"
import styles from "./CreditsCard.module.css"

export default function CreditsCard({ account }: { account: BillingAccount }) {
  const { data } = useWallet(account)
  if (!data?.credits_open) return null

  const expiring = expiringLine(data)
  return (
    <section className={styles.card} aria-labelledby="billing-credits">
      <div className={styles.main}>
        <h2 id="billing-credits" className={styles.title}>
          Credits
        </h2>
        <p className={styles.balance}>
          <span className={styles.number}>{formatCredits(data.balance)}</span> credits
        </p>
        {expiring && (
          <p className={styles.expiring}>
            <Icon icon="mdi:clock-alert-outline" width={16} height={16} aria-hidden="true" />
            <span>{expiring}</span>
          </p>
        )}
      </div>
      <Link href={creditsHref(account)} className={styles.open}>
        Open wallet
      </Link>
    </section>
  )
}
