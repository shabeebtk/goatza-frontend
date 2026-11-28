"use client"

import { useEntitlements } from "@/features/plans/hooks/usePlans"
import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"
import {
  SettingsSection,
  SettingsToggleRow,
} from "@/features/settings/components/SettingsMenu/SettingsMenu"
import Button from "@/shared/components/ui/Button/Button"

import { useTrialAlertSettings, useUpdateTrialAlertSettings } from "../../hooks/useTrialAlerts"
import { INSTANT_TRIAL_ALERTS_FEATURE } from "../../services/trialAlerts.api"
import styles from "./TrialAlertSettingsCard.module.css"

/**
 * Settings → Notifications → Trial alerts, for a player acting as themselves.
 *
 * The switch and the radius are optimistic. How they arrive is the server's
 * answer (`delivery`): instant with Pro, otherwise one summary a day at the
 * server's `digest_time_label`. Nothing here names a number of alerts or a
 * price.
 */
export default function TrialAlertSettingsCard() {
  const { data, isLoading, isError, refetch, isRefetching } = useTrialAlertSettings()
  const update = useUpdateTrialAlertSettings()
  const { data: entitlements } = useEntitlements()
  const userId = useAuthStore((s) => s.user?.id ?? "")

  let body
  if (isLoading) {
    body = <div className={styles.skeleton} aria-hidden="true" data-testid="trial-alerts-skeleton" />
  } else if (isError || !data) {
    body = (
      <div className={styles.block} role="alert">
        <p className={styles.note}>Couldn&apos;t load your trial alerts.</p>
        <Button variant="outline" size="sm" onClick={() => refetch()} loading={isRefetching}>
          Try again
        </Button>
      </div>
    )
  } else {
    const openUpgrade = () =>
      openUpgradeForKey(INSTANT_TRIAL_ALERTS_FEATURE, entitlements, {
        name: "Instant trial alerts",
        message: "Get new trials the moment they're posted, with Pro.",
        account: { type: "person", id: userId },
      })

    body = (
      <>
        <SettingsToggleRow
          icon="mdi:whistle-outline"
          label="New trial alerts"
          description="When a club posts a trial that fits your sport, age and position"
          checked={data.enabled}
          busy={update.isPending}
          onChange={(next) => update.mutate({ enabled: next })}
        />

        <div className={styles.block}>
          <p className={styles.blockLabel} id="trial-alert-radius">
            How far away
          </p>
          <div className={styles.chips} role="group" aria-labelledby="trial-alert-radius">
            {data.radius_choices.map((km) => (
              <button
                key={km}
                type="button"
                className={`${styles.chip} ${km === data.radius_km ? styles.chipOn : ""}`}
                aria-pressed={km === data.radius_km}
                disabled={!data.enabled}
                onClick={() => km !== data.radius_km && update.mutate({ radius_km: km })}
              >
                Within {km} km
              </button>
            ))}
          </div>
          {!data.enabled && (
            <p className={styles.note}>Turn alerts on to choose a distance.</p>
          )}
        </div>

        <div className={`${styles.block} ${styles.delivery}`}>
          {data.delivery === "instant" ? (
            <p className={styles.deliveryLine}>
              You get these instantly. <ProBadge size="sm" />
            </p>
          ) : (
            <>
              <p className={styles.deliveryLine}>
                You get one summary a day at {data.digest_time_label}.
              </p>
              <button type="button" className={styles.textButton} onClick={openUpgrade}>
                Get them instantly with Pro
              </button>
            </>
          )}
        </div>
      </>
    )
  }

  return <SettingsSection title="Trial alerts">{body}</SettingsSection>
}
