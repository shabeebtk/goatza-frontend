"use client"

import { useEffect, useRef } from "react"
import { Icon } from "@iconify/react"

import Button from "@/shared/components/ui/Button/Button"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useBackToClose, whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"

import { useApplicationInsights } from "../../hooks/useApplicationInsights"
import { formatSeenDateTime } from "../../insightsFormat"
import type { ApplicationMatch } from "../../services/applicationInsights.api"
import styles from "./ApplicationInsightsSheet.module.css"

/**
 * One application, from the applicant's side (Pro): when the club first
 * opened it, where they were in the queue, and how they match the trial on
 * their profile today. A bottom sheet on a phone, a dialog from 768px, with
 * the scroll lock and one history entry (back closes it).
 *
 * Opened only when the card says the insights are unlocked. If the answer is
 * locked anyway (the plan changed meanwhile), the sheet closes and `onLocked`
 * runs once history has settled, so the upgrade sheet opens in its place.
 */
export default function ApplicationInsightsSheet({
  applicationId,
  onClose,
  onLocked,
}: {
  applicationId: string
  onClose: () => void
  onLocked: () => void
}) {
  useBodyScrollLock()
  const { requestClose } = useBackToClose(onClose)
  const { data, isLoading, isError, refetch, isRefetching } = useApplicationInsights(
    applicationId,
    true
  )

  const handledLock = useRef(false)
  useEffect(() => {
    if (!data?.locked || handledLock.current) return
    handledLock.current = true
    requestClose()
    whenHistorySettled(onLocked)
  }, [data, onLocked, requestClose])

  let body
  if (isLoading || data?.locked) {
    body = (
      <div className={styles.skeleton} aria-hidden="true" data-testid="insights-skeleton">
        {[0, 1, 2].map((index) => (
          <span key={index} className={styles.skeletonRow} />
        ))}
      </div>
    )
  } else if (isError || !data) {
    body = (
      <div className={styles.error} role="alert">
        <p>Couldn&apos;t load these insights.</p>
        <Button variant="outline" size="sm" onClick={() => refetch()} loading={isRefetching}>
          Try again
        </Button>
      </div>
    )
  } else {
    body = (
      <>
        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt className={styles.rowLabel}>
              <Icon icon="mdi:eye-outline" width={18} height={18} aria-hidden="true" />
              Seen by club
            </dt>
            <dd className={styles.rowValue}>
              {data.seen_by_club_at ? formatSeenDateTime(data.seen_by_club_at) : "Not yet"}
            </dd>
          </div>

          <div className={styles.row}>
            <dt className={styles.rowLabel}>
              <Icon icon="mdi:account-group-outline" width={18} height={18} aria-hidden="true" />
              Your place
            </dt>
            <dd className={styles.rowValue}>
              You were applicant #{data.applied_rank} of {data.applicants_count}
            </dd>
          </div>
        </dl>
        <MatchRows match={data.match} />
      </>
    )
  }

  return (
    <Portal>
      <BackdropTransition
        className={styles.backdrop}
        onClick={(event) => {
          if (event.target === event.currentTarget) requestClose()
        }}
      >
        <SheetTransition
          modalFrom={768}
          className={styles.sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby="application-insights-title"
        >
          <div className={styles.handle} aria-hidden="true" />
          <div className={styles.header}>
            <h2 id="application-insights-title" className={styles.title}>
              Application insights
            </h2>
            <button type="button" className={styles.close} onClick={requestClose} aria-label="Close">
              <Icon icon="mdi:close" width={20} height={20} />
            </button>
          </div>
          <div className={styles.body}>{body}</div>
          <p className={styles.footer}>
            Clubs never see whether you use Pro, and Pro never changes your place in their list.
          </p>
        </SheetTransition>
      </BackdropTransition>
    </Portal>
  )
}

function Check({ ok }: { ok: boolean }) {
  return (
    <Icon
      icon={ok ? "mdi:check-circle" : "mdi:close-circle"}
      width={18}
      height={18}
      className={ok ? styles.yes : styles.no}
      aria-label={ok ? "Yes" : "No"}
      role="img"
    />
  )
}

function MatchRows({ match }: { match: ApplicationMatch }) {
  const sportOk = match.sport_match !== "none"

  return (
    <section className={styles.match} aria-labelledby="application-match-title">
      <div className={styles.matchHead}>
        <h3 id="application-match-title" className={styles.matchTitle}>
          Your match
        </h3>
        <span className={styles.matchNote}>Based on your profile today</span>
      </div>
      <dl className={styles.rows}>
        <div className={styles.row}>
          <dt className={styles.rowLabel}>Sport</dt>
          <dd className={styles.rowValue}>
            <Check ok={sportOk} />
          </dd>
        </div>

        {match.position_match !== null && (
          <div className={styles.row}>
            <dt className={styles.rowLabel}>Position</dt>
            <dd className={styles.rowValue}>
              {match.position_match ? (
                <>
                  <Check ok />
                  {match.your_positions.length > 0 && <span>{match.your_positions.join(", ")}</span>}
                </>
              ) : (
                <>
                  <Check ok={false} />
                  <span>They&apos;re looking for {match.wanted_positions.join(", ")}</span>
                </>
              )}
            </dd>
          </div>
        )}

        {(match.is_remote || match.distance_km !== null) && (
          <div className={styles.row}>
            <dt className={styles.rowLabel}>Distance</dt>
            <dd className={styles.rowValue}>
              {match.is_remote ? "Remote" : `${match.distance_km} km away`}
            </dd>
          </div>
        )}

        {match.age_category && (
          <div className={styles.row}>
            <dt className={styles.rowLabel}>Age group</dt>
            <dd className={styles.rowValue}>
              <span>{match.age_category}</span>
              <Check ok />
            </dd>
          </div>
        )}
      </dl>
    </section>
  )
}
