"use client"

/**
 * "Payment didn't go through": the failed state of the result screen, as a
 * piece. BillingResultScreen draws it full screen after a failed checkout; the
 * credits wallet draws it in a sheet after a failed pack or monthly credits
 * payment (PaymentFailedSheet). Same words, same look.
 */

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"

import styles from "./BillingResultScreen.module.css"

export const MONEY_BACK_LINE =
  "If money left your account, it comes back automatically in 5–7 days."

export default function PaymentFailedPanel({
  lead,
  reason,
  actions,
  titleId = "billing-result-title",
  titleAs: Title = "h1",
}: {
  /** What did not change, before the money-back line. */
  lead: string
  /** Razorpay's own sentence, or "". */
  reason: string
  actions: ReactNode
  titleId?: string
  titleAs?: "h1" | "h2"
}) {
  return (
    <section className={styles.state} aria-labelledby={titleId}>
      <span className={`${styles.mark} ${styles.markFailed}`} aria-hidden="true">
        <Icon icon="mdi:close-thick" width={40} height={40} />
      </span>
      <Title id={titleId} className={styles.title}>
        Payment didn&rsquo;t go through
      </Title>
      <p className={styles.lead}>
        {lead} {MONEY_BACK_LINE}
      </p>
      {reason && <p className={styles.reason}>{reason}</p>}
      <div className={styles.actions}>{actions}</div>
    </section>
  )
}
