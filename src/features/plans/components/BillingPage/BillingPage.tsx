"use client"

/**
 * Billing: /settings/billing for a person, /organization/admin/[id]/billing for
 * a club. Any member of a club may open it; the actions are for whoever the
 * server says `can_manage` (a person always; a club member with billing.manage).
 *
 * Top to bottom: the grace / cancelled banners, the plan card (dark), the
 * Credits card (only while credits are open), a switch or resume waiting to
 * start, the payment method, what the account is using, the receipts, and
 * "Cancel Pro".
 */

import { useState } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import CreditsCard from "@/features/plans/credits/components/CreditsCard/CreditsCard"
import { BackHeader } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"

import {
  accountAudience,
  billingErrorSentence,
  formatDay,
  receiptHref,
} from "../../billing"
import { OPENING_PAYMENT_LABEL, useCheckout } from "../../checkout/useCheckout"
import { formatRupees, pricingHref, yearlySaving } from "../../format"
import { useBillingSummary, useCancelSubscription, usePayments } from "../../hooks/useBilling"
import { useEntitlements } from "../../hooks/usePlans"
import type {
  BillingAccount,
  BillingSummary,
  EntitlementFeature,
  Entitlements,
  PaymentRow,
  PlanInterval,
} from "../../types"
import styles from "./BillingPage.module.css"

const INTERVAL_WORD: Record<PlanInterval, string> = { month: "Monthly", year: "Yearly" }
const PER: Record<PlanInterval, string> = { month: "month", year: "year" }
const CHANGE_METHOD_LINE =
  "To change it, cancel and subscribe again, or update the AutoPay mandate in your UPI app."
const OWNER_ONLY_LINE = "Only an owner can change the plan."
const USAGE_ROWS = 6

export default function BillingPage({ account }: { account: BillingAccount }) {
  const summary = useBillingSummary(account)
  const fallback =
    account.kind === "organization" ? `/organization/admin/${account.orgId}/settings` : "/settings"

  return (
    <div className={styles.page}>
      <BackHeader title="Billing" fallback={fallback} />
      {summary.data ? (
        <BillingBody account={account} summary={summary.data} />
      ) : summary.isError ? (
        <div className={styles.errorState} role="alert">
          <p className={styles.errorText}>Couldn&rsquo;t load your plan right now.</p>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void summary.refetch()}
          >
            Try again
          </button>
        </div>
      ) : (
        <BillingSkeleton />
      )}
    </div>
  )
}

function BillingSkeleton() {
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label="Loading your plan">
      <div className={`${styles.bone} ${styles.boneCard}`} />
      <div className={`${styles.bone} ${styles.boneLine}`} />
      <div className={`${styles.bone} ${styles.boneBlock}`} />
    </div>
  )
}

function BillingBody({ account, summary }: { account: BillingAccount; summary: BillingSummary }) {
  const { show } = useToast()
  const checkout = useCheckout(account)
  const cancel = useCancelSubscription(account)
  const [askingCancel, setAskingCancel] = useState(false)

  const sub = summary.subscription
  const scheduled = summary.scheduled
  const canManage = summary.can_manage
  const ending = Boolean(sub?.cancel_at_period_end) && !scheduled
  const until = formatDay(sub?.current_period_end)
  const cancellable =
    !!sub &&
    !sub.cancel_at_period_end &&
    ["authenticated", "active", "pending"].includes(sub.status)

  const confirmCancel = () => {
    setAskingCancel(false)
    cancel.mutate(undefined, {
      onSuccess: (next) =>
        show({
          title: `${sub?.plan_name ?? next.plan.name} is cancelled`,
          message: until ? `It stays on until ${until}.` : undefined,
          variant: "success",
        }),
      onError: (error) => show({ title: billingErrorSentence(error), variant: "error" }),
    })
  }

  return (
    <div className={styles.body}>
      {sub?.in_grace && (
        <div className={`${styles.banner} ${styles.bannerWarn}`} role="status">
          <Icon icon="mdi:alert-circle-outline" width={22} height={22} aria-hidden="true" />
          <p className={styles.bannerText}>
            Your renewal didn&rsquo;t go through. We&rsquo;ll try again over the next few
            days. Pro stays on meanwhile; if it keeps failing you move to Free and nothing is
            deleted.
          </p>
        </div>
      )}

      {ending && (
        <div className={styles.banner} role="status">
          <Icon icon="mdi:calendar-end" width={22} height={22} aria-hidden="true" />
          <div className={styles.bannerMain}>
            <p className={styles.bannerText}>
              Pro ends on {until}. You won&rsquo;t be charged again.
            </p>
            {canManage && (
              <button
                type="button"
                className={styles.bannerAction}
                disabled={checkout.busy}
                aria-busy={checkout.busy}
                onClick={() => void checkout.startResume()}
              >
                {checkout.busy ? OPENING_PAYMENT_LABEL : "Resume Pro"}
              </button>
            )}
          </div>
        </div>
      )}

      <PlanCard
        account={account}
        summary={summary}
        busy={checkout.busy}
        onSwitch={(interval) => void checkout.startSwitch(interval)}
      />

      <CreditsCard account={account} />

      {scheduled && (
        <p className={styles.scheduled}>
          <Icon icon="mdi:calendar-clock" width={18} height={18} aria-hidden="true" />
          <span>
            {INTERVAL_WORD[scheduled.interval]} starts on {formatDay(scheduled.starts_at)} (
            {formatRupees(scheduled.amount)})
          </span>
        </p>
      )}

      {!canManage && <p className={styles.ownerOnly}>{OWNER_ONLY_LINE}</p>}

      {sub?.method_detail && (
        <section className={styles.section} aria-labelledby="billing-method">
          <h2 id="billing-method" className={styles.sectionTitle}>
            Payment method
          </h2>
          <p className={styles.method}>{sub.method_detail}</p>
          <p className={styles.muted}>{CHANGE_METHOD_LINE}</p>
        </section>
      )}

      <UsageSection account={account} />

      {canManage && <ReceiptsSection account={account} />}

      {canManage && cancellable && (
        <div className={styles.cancelRow}>
          <button
            type="button"
            className={styles.cancelButton}
            disabled={cancel.isPending}
            onClick={() => setAskingCancel(true)}
          >
            {cancel.isPending ? "Cancelling…" : "Cancel Pro"}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={askingCancel}
        title={`Cancel ${sub?.plan_name ?? "Pro"}?`}
        message={`It stays on until ${until} and you won't be charged again. Nothing is deleted.`}
        confirmLabel="Cancel plan"
        cancelLabel="Keep it"
        tone="danger"
        onConfirm={confirmCancel}
        onCancel={() => setAskingCancel(false)}
      />
    </div>
  )
}

/* ── The plan card ─────────────────────────────────────────── */

function PlanCard({
  account,
  summary,
  busy,
  onSwitch,
}: {
  account: BillingAccount
  summary: BillingSummary
  busy: boolean
  onSwitch: (interval: PlanInterval) => void
}) {
  const sub = summary.subscription

  if (!sub) {
    const free = summary.plan.tier === "free"
    return (
      <section className={styles.planCard} aria-labelledby="billing-plan">
        <p className={styles.planEyebrow}>Your plan</p>
        <h2 id="billing-plan" className={styles.planName}>
          You&rsquo;re on {summary.plan.name}
        </h2>
        {free && (
          <Link href={pricingHref(accountAudience(account))} className={styles.planAction}>
            See plans
          </Link>
        )}
      </section>
    )
  }

  const other: PlanInterval = sub.interval === "month" ? "year" : "month"
  const canSwitch =
    summary.can_manage &&
    !sub.cancel_at_period_end &&
    !summary.scheduled &&
    ["authenticated", "active"].includes(sub.status) &&
    Boolean(summary.prices.month && summary.prices.year)
  const saving = yearlySaving({
    prices: (["month", "year"] as const).flatMap((interval) => {
      const price = summary.prices[interval]
      return price ? [{ interval, ...price }] : []
    }),
  })

  const status = sub.in_grace
    ? "Payment due · retrying"
    : sub.cancel_at_period_end
      ? `Ends on ${formatDay(sub.current_period_end)}`
      : sub.next_charge_at
        ? `Next charge ${formatRupees(sub.amount)} on ${formatDay(sub.next_charge_at)}`
        : ""

  return (
    <section className={styles.planCard} aria-labelledby="billing-plan">
      <p className={styles.planEyebrow}>Your plan</p>
      <h2 id="billing-plan" className={styles.planName}>
        {sub.plan_name} <span className={styles.planInterval}>· {INTERVAL_WORD[sub.interval]}</span>
      </h2>
      <p className={styles.planPrice}>
        <span className={styles.planAmount}>{formatRupees(sub.amount)}</span>
        <span className={styles.planPer}> / {PER[sub.interval]}</span>
      </p>
      {status && (
        <p className={`${styles.planStatus} ${sub.in_grace ? styles.planStatusWarn : ""}`}>
          {status}
        </p>
      )}
      {canSwitch && (
        <button
          type="button"
          className={styles.planAction}
          disabled={busy}
          aria-busy={busy}
          onClick={() => onSwitch(other)}
        >
          {busy
            ? OPENING_PAYMENT_LABEL
            : other === "year"
              ? saving
                ? `Switch to yearly · save ${saving}%`
                : "Switch to yearly"
              : "Switch to monthly"}
        </button>
      )}
    </section>
  )
}

/* ── What you're using ─────────────────────────────────────── */

function matchesAccount(entitlements: Entitlements, account: BillingAccount) {
  if (account.kind === "organization") {
    return (
      entitlements.account.type === "organization" && entitlements.account.id === account.orgId
    )
  }
  return entitlements.account.type === "person"
}

function UsageRow({ feature }: { feature: EntitlementFeature }) {
  const used = feature.used ?? 0
  if (feature.limit === null) {
    return (
      <li className={styles.usageRow}>
        <span className={styles.usageName}>{feature.name}</span>
        <span className={styles.usageValue}>{used} · no limit</span>
      </li>
    )
  }
  const max = Math.max(feature.limit, 1)
  const full = used >= feature.limit
  return (
    <li className={styles.usageRow}>
      <span className={styles.usageName}>{feature.name}</span>
      <span className={styles.usageValue}>
        {used} of {feature.limit}
      </span>
      <meter
        className={`${styles.meter} ${full ? styles.meterFull : ""}`}
        min={0}
        max={max}
        value={Math.min(used, max)}
        aria-label={`${feature.name}: ${used} of ${feature.limit}`}
      />
    </li>
  )
}

function UsageSection({ account }: { account: BillingAccount }) {
  const { data } = useEntitlements()
  if (!data || !matchesAccount(data, account)) return null

  const rows = data.features
    .filter((feature) => feature.kind === "limit" && feature.used !== null)
    .slice(0, USAGE_ROWS)
  if (rows.length === 0) return null

  return (
    <section className={styles.section} aria-labelledby="billing-usage">
      <h2 id="billing-usage" className={styles.sectionTitle}>
        What you&rsquo;re using
      </h2>
      <ul className={styles.usageList}>
        {rows.map((feature) => (
          <UsageRow key={feature.key} feature={feature} />
        ))}
      </ul>
    </section>
  )
}

/* ── Receipts ──────────────────────────────────────────────── */

const STATUS_WORD: Record<PaymentRow["status"], string> = {
  captured: "Paid",
  failed: "Failed",
  refunded: "Refunded",
}

function ReceiptsSection({ account }: { account: BillingAccount }) {
  const payments = usePayments(account)
  const rows = payments.data?.pages.flatMap((page) => page.results) ?? []
  if (rows.length === 0) return null

  return (
    <section className={styles.section} aria-labelledby="billing-receipts">
      <h2 id="billing-receipts" className={styles.sectionTitle}>
        Receipts
      </h2>
      <ul className={styles.receipts}>
        {rows.map((row) => (
          <li key={row.id}>
            <Link href={receiptHref(account, row.id)} className={styles.receiptRow}>
              <span className={styles.receiptMain}>
                <span className={styles.receiptTitle}>{row.description || "Payment"}</span>
                <span className={styles.receiptDate}>
                  {formatDay(row.paid_at ?? row.created_at ?? null)}
                </span>
              </span>
              <span className={styles.receiptSide}>
                <span className={styles.receiptAmount}>{formatRupees(row.amount)}</span>
                <span
                  className={`${styles.receiptStatus} ${row.status === "failed" ? styles.receiptStatusFailed : ""}`}
                >
                  {STATUS_WORD[row.status]}
                </span>
              </span>
              <Icon
                icon="mdi:chevron-right"
                width={20}
                height={20}
                className={styles.receiptChevron}
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
      {payments.hasNextPage && (
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={payments.isFetchingNextPage}
          onClick={() => void payments.fetchNextPage({ cancelRefetch: false })}
        >
          {payments.isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      )}
    </section>
  )
}
