"use client"

/**
 * The upgrade sheet: what the plan said no to, what the next plan has, and what
 * this person can do about it.
 *
 * A bottom sheet on a phone, a dialog from 768px, over everything else that can
 * be open (--z-upgrade-sheet): a refusal can come from inside any overlay. It
 * follows the overlay rules in CLAUDE.md — the one scroll lock, one history
 * entry so Android's back closes it, focus kept inside and given back.
 *
 * It never says "you can't": it says what the plan includes. And it offers an
 * upgrade only to somebody who could buy one. A coach who hits the club's limit
 * is told who can change it.
 */

import { useEffect, useId, useRef } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import { useFocusTrap } from "@/features/onboarding/hooks/useFocusTrap"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { ORG_PERMISSIONS, useOrgPermission } from "@/shared/permissions/orgPermissions"
import { useAuthStore } from "@/store/auth.store"

import { countWithUnit, formatRupees, pricingHref } from "../../format"
import { featureOf, planKeys, useEntitlements } from "../../hooks/usePlans"
import { useUpgradeSheetStore } from "../../store/upgradeSheet.store"
import type { PlanErrorPayload, PlanUpgrade } from "../../types"
import styles from "./UpgradeSheet.module.css"

/**
 * "2 of 2 active trials used"; with no count (the dashboard's locked range)
 * "Get 90 days with Club Pro"; for a switch "Applicant download is part of
 * Club Pro".
 */
export function upgradeTitle(payload: PlanErrorPayload, unit = ""): string {
  const { upgrade } = payload
  if (payload.code === "plan_limit") {
    if (payload.limit !== null && payload.used !== null) {
      return `${payload.used} of ${payload.limit} ${payload.feature_name.toLowerCase()} used`
    }
    // Nothing was counted, so say what the next plan gives rather than calling
    // the feature Pro's: Free has some of it too.
    if (payload.used === null && upgrade) {
      if (upgrade.value === null) return `No limit with ${upgrade.plan_name}`
      if (typeof upgrade.value === "number") {
        return `Get ${countWithUnit(upgrade.value, unit)} with ${upgrade.plan_name}`
      }
    }
  }
  return `${payload.feature_name} is part of ${upgrade?.plan_name ?? "Pro"}`
}

/** What the account has now: "2 trials", "No limit", "Not included". */
function currentValue(payload: PlanErrorPayload, unit: string): string {
  if (payload.code === "plan_required") return "Not included"
  if (payload.limit === null) return "No limit"
  return countWithUnit(payload.limit, unit)
}

/** What the next plan has, in the same words: "30 programs", "No limit", "Included". */
function upgradeValue(upgrade: PlanUpgrade, unit: string): string {
  if (typeof upgrade.value === "number") return countWithUnit(upgrade.value, unit)
  if (upgrade.value === null) return "No limit"
  return upgrade.value_label
}

export default function UpgradeSheet({
  payload,
  onClose,
}: {
  payload: PlanErrorPayload
  onClose: () => void
}) {
  useBodyScrollLock()
  const { requestClose, navigateAway } = useBackToClose(onClose)

  const sheetRef = useRef<HTMLDivElement>(null)
  useFocusTrap(sheetRef, true)

  const titleId = useId()
  const bodyId = useId()

  // Captured at the window so Escape closes this and not also whatever it opened
  // over (LegalConsentModal does the same).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      requestClose()
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [requestClose])

  // A refusal means the counts on file are behind.
  const queryClient = useQueryClient()
  const source = useUpgradeSheetStore((s) => s.source)
  const openedAt = useUpgradeSheetStore((s) => s.openedAt)
  useEffect(() => {
    if (source === "server") queryClient.invalidateQueries({ queryKey: planKeys.all })
  }, [queryClient, source, openedAt])

  // Only for the word after the number: the refusal itself doesn't carry one.
  const { data: entitlements } = useEntitlements()
  const unit = featureOf(entitlements, payload.feature)?.unit ?? ""

  const isOrg = payload.audience === "organization"
  const canManageBilling = useOrgPermission(ORG_PERMISSIONS.BILLING_MANAGE)
  const orgName = useAuthStore((s) => s.currentOrganization?.name)
  const canUpgrade = !isOrg || canManageBilling

  const { upgrade } = payload
  const href = pricingHref(payload.audience)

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
          ref={sheetRef}
          className={styles.sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          tabIndex={-1}
        >
          <div className={styles.handle} aria-hidden="true" />

          <div className={styles.scroll}>
            <span className={styles.icon} aria-hidden="true">
              <Icon
                icon={payload.code === "plan_limit" ? "mdi:gauge-full" : "mdi:lock-outline"}
                width={26}
                height={26}
              />
            </span>

            <h2 id={titleId} className={styles.title}>
              {upgradeTitle(payload, unit)}
            </h2>
            <p id={bodyId} className={styles.message}>
              {payload.message}
            </p>

            {upgrade && (
              <div className={styles.tiles}>
                <div className={styles.tile}>
                  <span className={styles.tilePlan}>{payload.plan.name}</span>
                  <span className={styles.tileValue}>{currentValue(payload, unit)}</span>
                </div>
                <div className={`${styles.tile} ${styles.tilePro}`}>
                  <span className={styles.tilePlan}>{upgrade.plan_name}</span>
                  <span className={styles.tileValue}>{upgradeValue(upgrade, unit)}</span>
                </div>
              </div>
            )}
          </div>

          <div className={styles.actions}>
            {!upgrade ? (
              <button type="button" className={styles.primary} onClick={requestClose}>
                OK
              </button>
            ) : (
              <>
                {!canUpgrade ? (
                  <p className={styles.note}>
                    Only an owner can change the plan. Ask an owner
                    {orgName ? ` of ${orgName}` : ""}.
                  </p>
                ) : !payload.pricing_visible ? (
                  <p className={styles.note}>Pro plans are coming soon.</p>
                ) : (
                  <>
                    <Link
                      href={href}
                      className={styles.primary}
                      onClick={(event) => {
                        // A new tab is the browser's to open; the sheet stays.
                        if (event.metaKey || event.ctrlKey || event.shiftKey) return
                        event.preventDefault()
                        navigateAway(href)
                      }}
                    >
                      See {upgrade.plan_name}
                    </Link>
                    {upgrade.price_from && (
                      <p className={styles.price}>
                        From {formatRupees(upgrade.price_from.amount)}/
                        {upgrade.price_from.interval}
                      </p>
                    )}
                  </>
                )}

                <button type="button" className={styles.secondary} onClick={requestClose}>
                  Not now
                </button>
              </>
            )}
          </div>
        </SheetTransition>
      </BackdropTransition>
    </Portal>
  )
}
