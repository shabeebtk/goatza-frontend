"use client"

/**
 * After checkout: /settings/billing/welcome, or the club's under its dashboard.
 * Full screen and calm, with nothing else on the page competing.
 *
 * - Confirming: asks GET /billing/subscription every 2 s. Pro → the success
 *   state. Still not Pro after 60 s → the pending state ("UPI payments can take a
 *   minute"), which keeps asking every 10 s while it is open: the webhook or the
 *   reconcile job will get there.
 * - `?status=failed&reason=…` → the failed state, with Razorpay's reason.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useHtmlFlag } from "@/shared/hooks/useHtmlFlag"
import { profilePath } from "@/shared/services/profileUrl"
import { useAuthStore } from "@/store/auth.store"

import { accountAudience, billingHref, formatDay } from "../../billing"
import { countWithUnit, pricingHref } from "../../format"
import { useBillingSummary } from "../../hooks/useBilling"
import { useEntitlements } from "../../hooks/usePlans"
import type { BillingAccount, BillingSummary, EntitlementFeature } from "../../types"
import styles from "./BillingResultScreen.module.css"

export const POLL_FAST_MS = 2_000
export const POLL_SLOW_MS = 10_000
export const PATIENCE_MS = 60_000

export default function BillingResultScreen({
  account,
  failed = false,
  reason = "",
}: {
  account: BillingAccount
  failed?: boolean
  reason?: string
}) {
  useBodyScrollLock(true)
  useHtmlFlag("data-chrome-covered")

  return (
    <div className={styles.screen}>
      <div className={styles.inner}>
        {failed ? (
          <FailedState account={account} reason={reason} />
        ) : (
          <ConfirmingState account={account} />
        )}
      </div>
    </div>
  )
}

/* ── Success and pending ───────────────────────────────────── */

function ConfirmingState({ account }: { account: BillingAccount }) {
  const [patienceOver, setPatienceOver] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setPatienceOver(true), PATIENCE_MS)
    return () => window.clearTimeout(timer)
  }, [])

  const { data } = useBillingSummary(account, {
    refetchInterval: (summary) =>
      summary?.plan.tier === "pro" ? false : patienceOver ? POLL_SLOW_MS : POLL_FAST_MS,
  })

  if (data?.plan.tier === "pro") return <SuccessState account={account} summary={data} />
  if (patienceOver) return <PendingState account={account} />

  return (
    <section className={styles.state} aria-labelledby="billing-result-title" aria-busy="true">
      <span className={styles.spinner} aria-hidden="true" />
      <h1 id="billing-result-title" className={styles.lead}>
        Confirming your payment…
      </h1>
    </section>
  )
}

function useAccountName(account: BillingAccount): string {
  const userName = useAuthStore((s) => s.user?.name || s.user?.username || "")
  const orgName = useAuthStore((s) =>
    account.kind === "organization"
      ? (s.organizations.find((org) => org.id === account.orgId)?.name ?? "")
      : ""
  )
  return account.kind === "organization" ? orgName || "Your club" : userName || "You"
}

/** "50 squads", "No limit on trials", "Applicant export". */
function unlockedLine(feature: EntitlementFeature): string {
  if (feature.kind === "switch") return feature.name
  if (feature.limit === null) return `No limit on ${feature.unit || feature.name.toLowerCase()}`
  return countWithUnit(feature.limit, feature.unit)
}

function SuccessState({ account, summary }: { account: BillingAccount; summary: BillingSummary }) {
  const name = useAccountName(account)
  const username = useAuthStore((s) => s.user?.username)
  const { data: entitlements } = useEntitlements()

  const until = formatDay(summary.subscription?.current_period_end)
  const lines =
    entitlements && entitlements.account.type === accountAudience(account)
      ? entitlements.features
          .filter((feature) => feature.available && feature.enabled)
          .slice(0, 3)
          .map(unlockedLine)
      : []

  const home =
    account.kind === "organization"
      ? { href: `/organization/admin/${account.orgId}/dashboard`, label: "Go to dashboard" }
      : username
        ? { href: profilePath(username, "user"), label: "View your profile" }
        : { href: "/home", label: "Go to home" }

  return (
    <section className={styles.state} aria-labelledby="billing-result-title">
      <span className={`${styles.mark} ${styles.markSuccess}`} aria-hidden="true">
        <Icon icon="mdi:check-bold" width={44} height={44} />
      </span>
      <h1 id="billing-result-title" className={styles.title}>
        You&rsquo;re Pro
      </h1>
      <p className={styles.lead}>
        {name} is on {summary.plan.name}
        {until && (
          <>
            {" until "}
            <span className={styles.nowrap}>{until}</span>
          </>
        )}
        .
      </p>

      {lines.length > 0 && (
        <div className={styles.unlocked}>
          <h2 className={styles.unlockedTitle}>Unlocked now</h2>
          <ul className={styles.unlockedList}>
            {lines.map((line) => (
              <li key={line} className={styles.unlockedItem}>
                <Icon
                  icon="mdi:check-circle"
                  width={20}
                  height={20}
                  className={styles.unlockedIcon}
                  aria-hidden="true"
                />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.actions}>
        <Link href={home.href} className={styles.primary}>
          {home.label}
        </Link>
        <Link href={billingHref(account)} className={styles.secondary}>
          Open Billing
        </Link>
      </div>
      <p className={styles.note}>Your receipt is in Billing and in your email.</p>
    </section>
  )
}

function PendingState({ account }: { account: BillingAccount }) {
  return (
    <section className={styles.state} aria-labelledby="billing-result-title" aria-live="polite">
      <span className={`${styles.mark} ${styles.markPending}`} aria-hidden="true">
        <Icon icon="mdi:timer-sand" width={40} height={40} />
      </span>
      <h1 id="billing-result-title" className={styles.title}>
        Confirming your payment
      </h1>
      <p className={styles.lead}>
        UPI payments can take a minute. This page updates by itself, and your receipt
        will be in Billing and in your email once it&rsquo;s through.
      </p>
      <div className={styles.actions}>
        <Link href={billingHref(account)} className={styles.secondary}>
          Open Billing
        </Link>
      </div>
    </section>
  )
}

/* ── Failed ────────────────────────────────────────────────── */

function FailedState({ account, reason }: { account: BillingAccount; reason: string }) {
  // Read once: a failed switch or resume leaves a Pro account on Pro.
  const { data } = useBillingSummary(account)
  const stillPro = data?.plan.tier === "pro"
  const tryAgain = stillPro ? billingHref(account) : pricingHref(accountAudience(account))

  return (
    <section className={styles.state} aria-labelledby="billing-result-title">
      <span className={`${styles.mark} ${styles.markFailed}`} aria-hidden="true">
        <Icon icon="mdi:close-thick" width={40} height={40} />
      </span>
      <h1 id="billing-result-title" className={styles.title}>
        Payment didn&rsquo;t go through
      </h1>
      <p className={styles.lead}>
        {stillPro
          ? "Your plan hasn't changed and nothing was charged."
          : "You're still on Free and nothing was charged."}{" "}
        If money left your account, it comes back automatically in 5–7 days.
      </p>
      {reason && <p className={styles.reason}>{reason}</p>}
      <div className={styles.actions}>
        <Link href={tryAgain} className={styles.primary}>
          Try again
        </Link>
        <Link href="/contact" className={styles.secondary}>
          Contact support
        </Link>
      </div>
    </section>
  )
}
