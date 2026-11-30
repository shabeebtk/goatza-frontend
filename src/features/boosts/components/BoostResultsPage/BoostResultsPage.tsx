"use client"

/**
 * One boost's results (/…/boosts/[boostId]): the big numbers (people reached,
 * impressions, taps; pushes and applications from taps for a trial), the days,
 * the audience, the dates and credits, a stopped boost's reason and refund,
 * and, while it runs and the viewer may, "Stop boost" with the refund preview
 * worked out by the server's own rule.
 */

import { useState } from "react"
import { Icon } from "@iconify/react"

import { formatDay } from "@/features/plans/billing"
import type { BillingAccount } from "@/features/plans/types"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { BackHeader } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import UnavailableState, {
  isUnavailableError,
} from "@/shared/components/UnavailableState/UnavailableState"
import { ORG_PERMISSIONS, useOrgPermission } from "@/shared/permissions/orgPermissions"

import {
  TYPE_WORDS,
  boostErrorSentence,
  boostsHref,
  audienceAtStartLine,
  creditsBackLine,
  creditsLabel,
  creditsBackToast,
  daysLeftLabel,
  formatCount,
  radiusLabel,
  refundPreview,
  stopConfirmMessage,
  stopReasonSentence,
  whoWords,
} from "../../boosts"
import { useBoost, useCancelBoost } from "../../hooks/useBoosts"
import type { Boost } from "../../types"
import BoostDailyChart from "../BoostDailyChart/BoostDailyChart"
import BoostStatusPill from "../BoostStatusPill/BoostStatusPill"
import styles from "./BoostResultsPage.module.css"

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statValue}>{formatCount(value)}</span>
      <span className={styles.statLabel}>{label}</span>
    </div>
  )
}

function audienceLines(boost: Boost): string[] {
  const audience = boost.audience
  const lines: string[] = []
  if (audience.radius_km) {
    lines.push(
      audience.center_label
        ? `${radiusLabel(audience.radius_km)} of ${audience.center_label}`
        : radiusLabel(audience.radius_km)
    )
  }
  lines.push(whoWords(boost.target_type, audience.who))
  if (boost.target_type !== "trial") {
    lines.push(
      audience.same_sport && audience.sport_name ? `Only ${audience.sport_name} people` : "Any sport"
    )
  } else if (audience.sport_name) {
    lines.push(`${audience.sport_name} players`)
  }
  if (boost.audience_estimate > 0) {
    lines.push(audienceAtStartLine(boost.audience_estimate))
  }
  return lines
}

export default function BoostResultsPage({
  account,
  boostId,
}: {
  account: BillingAccount
  boostId: string
}) {
  const { data: boost, isLoading, isError, error, refetch, isRefetching } = useBoost(
    account,
    boostId
  )
  const cancel = useCancelBoost(account)
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const clubBilling = useOrgPermission(ORG_PERMISSIONS.BILLING_MANAGE)
  const canManage = account.kind === "person" || clubBilling

  const frame = (children: React.ReactNode) => (
    <div className={styles.page}>
      <BackHeader title="Boost results" fallback={boostsHref(account)} />
      <div className={styles.body}>{children}</div>
    </div>
  )

  if (isLoading) {
    return frame(
      <div className={styles.skeleton} aria-hidden="true">
        <span className={styles.bone} />
        <span className={styles.boneTall} />
      </div>
    )
  }
  if (isUnavailableError(error)) return frame(<UnavailableState icon="mdi:rocket-launch-outline" />)
  if (isError || !boost) {
    return frame(
      <div className={styles.state} role="alert">
        <p>Couldn&apos;t load this boost.</p>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => refetch()}
          disabled={isRefetching}
        >
          Try again
        </button>
      </div>
    )
  }

  const stats = boost.stats
  const isTrial = boost.target_type === "trial"
  const active = boost.status === "active"
  const preview = refundPreview(boost)

  const stop = () => {
    setAsking(false)
    cancel.mutate(boost.id, {
      onSuccess: (stopped) => {
        toast.show({ title: creditsBackToast(stopped.refunded_credits), variant: "success" })
      },
      onError: (err) => {
        toast.show({ title: boostErrorSentence(err), variant: "error" })
      },
    })
  }

  return frame(
    <>
      <section className={styles.head}>
        <Avatar
          src={boost.target.image || undefined}
          initials={(boost.target.name || boost.title).slice(0, 2).toUpperCase()}
          size="lg"
        />
        <div className={styles.headText}>
          <span className={styles.type}>{TYPE_WORDS[boost.target_type]}</span>
          <h1 className={styles.name}>{boost.target.name || boost.title}</h1>
          {boost.target.subtitle && <p className={styles.subtitle}>{boost.target.subtitle}</p>}
          <div className={styles.statusRow}>
            <BoostStatusPill status={boost.status} />
            {active && <span className={styles.left}>{daysLeftLabel(boost.days_left)}</span>}
          </div>
        </div>
      </section>

      {boost.status === "stopped" && (
        <p className={styles.notice} role="status">
          <Icon icon="mdi:pause-circle-outline" width={18} height={18} aria-hidden="true" />
          <span>
            {stopReasonSentence(boost)} {creditsBackLine(boost.refunded_credits)}.
          </span>
        </p>
      )}
      {boost.status === "cancelled" && boost.refunded_credits > 0 && (
        <p className={styles.notice} role="status">
          <Icon icon="mdi:information-outline" width={18} height={18} aria-hidden="true" />
          <span>You stopped this boost. {creditsBackLine(boost.refunded_credits)}.</span>
        </p>
      )}

      <section className={styles.stats} aria-label="Results">
        <Stat label="People reached" value={stats.reach} />
        <Stat label="Impressions" value={stats.impressions} />
        <Stat label="Taps" value={stats.taps} />
        {isTrial && <Stat label="Pushes sent" value={stats.pushes_sent} />}
        {isTrial && stats.applications_from_taps != null && (
          <Stat label="Applications from taps" value={stats.applications_from_taps} />
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Day by day</h2>
        <BoostDailyChart daily={stats.daily} />
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Who saw it</h2>
        <ul className={styles.lines}>
          {audienceLines(boost).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Dates and credits</h2>
        <dl className={styles.facts}>
          <div>
            <dt>Started</dt>
            <dd>{formatDay(boost.starts_at)}</dd>
          </div>
          <div>
            <dt>{active ? "Ends" : "Ended"}</dt>
            <dd>{formatDay(active ? boost.ends_at : boost.ended_at ?? boost.ends_at)}</dd>
          </div>
          <div>
            <dt>Paid</dt>
            <dd>
              {formatCount(boost.credits)} credits for {boost.days} days
            </dd>
          </div>
          {boost.refunded_credits > 0 && (
            <div>
              <dt>Back</dt>
              <dd>{creditsLabel(boost.refunded_credits)}</dd>
            </div>
          )}
        </dl>
      </section>

      {active && canManage && (
        <button
          type="button"
          className={styles.stop}
          onClick={() => setAsking(true)}
          disabled={cancel.isPending}
        >
          <Icon icon="mdi:pause-circle-outline" width={18} height={18} aria-hidden="true" />
          {cancel.isPending ? "Stopping…" : "Stop boost"}
        </button>
      )}

      <ConfirmDialog
        open={asking}
        title="Stop boost"
        message={stopConfirmMessage(preview)}
        confirmLabel="Stop boost"
        cancelLabel="Keep it running"
        tone="danger"
        onConfirm={stop}
        onCancel={() => setAsking(false)}
      />
    </>
  )
}
