"use client"

/**
 * The detail page's follow-up reminder (Pro: "org.enquiry_tools").
 *
 *   - None: "Remind me" opens the sheet: quick picks (Later today 6 pm while
 *     that is still ahead, Tomorrow 10 am, In 3 days 10 am, Next week 10 am)
 *     and Custom (a date and a time), then PATCH.
 *   - Set: "Reminder · Thu 4 Dec, 10:00 am" (by whoever set it, when that is
 *     someone else), with Change and Clear.
 *   - Locked (the org's plan doesn't include it): "Remind me" / Change carry a
 *     PRO tag and open the upgrade sheet, and nothing is sent. The sheet itself
 *     tells a member without billing.manage to ask an owner. Clearing is never
 *     locked.
 *
 * Times are picked and shown on the device's clock and sent as ISO instants.
 * Entitlements that haven't arrived (or failed) never lock anything: the
 * server's own refusal opens the upgrade sheet by itself.
 */

import { useId, useState } from "react"
import { Icon } from "@iconify/react"

import { getApiErrorMessage } from "@/core/api/getApiErrorMessage"
import { pageFieldErrors } from "@/features/orgPage/pageErrors"
import PageSheet from "@/features/orgPage/components/PageSheet/PageSheet"
import { PageTextField } from "@/features/orgPage/components/PageFields/PageFields"
import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { featureOf, useEntitlements } from "@/features/plans/hooks/usePlans"
import { isPlanError } from "@/features/plans/planErrors"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import type { Entitlements } from "@/features/plans/types"
import Button from "@/shared/components/ui/Button/Button"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { settleViewport } from "@/shared/utils/settleViewport"
import { useAuthStore } from "@/store/auth.store"
import {
  ENQUIRY_TOOLS_FEATURE,
  FOLLOW_UP_RANGE_MESSAGE,
  customReminderAt,
  dayValue,
  inReminderRange,
  lastReminderDay,
  quickReminders,
  reminderLabel,
} from "../../followUp"
import { useUpdateEnquiry } from "../../hooks/useEnquiries"
import type { EnquiryDetail } from "../../types"
import styles from "./FollowUpBlock.module.css"

/** The org's own entitlements, or null when what is loaded is another account's. */
function orgEntitlements(entitlements: Entitlements | undefined, orgId: string): Entitlements | null {
  if (!entitlements) return null
  return entitlements.account.type === "organization" && entitlements.account.id === orgId ? entitlements : null
}

export default function FollowUpBlock({ orgId, enquiry }: { orgId: string; enquiry: EnquiryDetail }) {
  const ids = useId()
  const toast = useToast()
  const update = useUpdateEnquiry(orgId)
  const { data } = useEntitlements()
  const entitlements = orgEntitlements(data, orgId)
  const locked = featureOf(entitlements, ENQUIRY_TOOLS_FEATURE)?.enabled === false
  const me = useAuthStore((s) => s.user)
  const [sheetOpen, setSheetOpen] = useState(false)

  const at = enquiry.follow_up_at ?? null
  const now = new Date()
  const label = reminderLabel(at, now)
  const due = !!enquiry.follow_up_due
  const sent = !!at && !due && new Date(at).getTime() <= now.getTime()
  const byName = enquiry.follow_up_by_name?.trim()
  const bySomeoneElse = !!byName && byName !== me?.name?.trim() && byName !== me?.username

  const openUpgrade = () =>
    openUpgradeForKey(ENQUIRY_TOOLS_FEATURE, entitlements, {
      name: "Enquiry reminders",
      message: "Reminders to follow up on enquiries come with Pro.",
      account: { type: "organization", id: orgId },
    })

  const pick = () => {
    if (locked) openUpgrade()
    else setSheetOpen(true)
  }

  const clear = () =>
    update.mutate(
      { enquiryId: enquiry.id, body: { follow_up_at: null } },
      {
        onSuccess: () => toast.show({ title: "Reminder cleared", variant: "success", position: "top-center" }),
        onError: (err) =>
          toast.show({
            title: "Couldn't clear the reminder",
            message: getApiErrorMessage(err),
            variant: "error",
            position: "top-center",
          }),
      }
    )

  return (
    <section className={styles.card} aria-labelledby={`${ids}-title`}>
      <h2 id={`${ids}-title`} className={styles.title}>
        Follow-up
      </h2>

      {at && label ? (
        <>
          <p className={styles.reminder}>
            <Icon
              icon={due ? "mdi:bell-ring" : "mdi:bell-outline"}
              width={20}
              height={20}
              className={due ? styles.iconDue : styles.icon}
              aria-hidden="true"
            />
            <span className={styles.text}>
              <span className={styles.when}>
                {sent ? "Reminded" : "Reminder"} · {label}
              </span>
              {bySomeoneElse && <span className={styles.by}> by {byName}</span>}
            </span>
            {due && (
              <span className={styles.dueTag}>
                <Icon icon="mdi:alert-circle-outline" width={14} height={14} aria-hidden="true" />
                Due
              </span>
            )}
          </p>
          <div className={styles.actions}>
            <Button variant="outline" onClick={pick} disabled={update.isPending}>
              Change
              {locked && <ProBadge size="sm" className={styles.pro} />}
            </Button>
            <Button variant="ghost" onClick={clear} loading={update.isPending}>
              Clear
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className={styles.empty}>Get a reminder when it&apos;s time to call them back.</p>
          <div className={styles.actions}>
            <Button
              variant="outline"
              onClick={pick}
              leftIcon={<Icon icon="mdi:bell-plus-outline" width={18} height={18} aria-hidden="true" />}
            >
              Remind me
              {locked && <ProBadge size="sm" className={styles.pro} />}
            </Button>
          </div>
        </>
      )}

      <OverlayPresence>
        {sheetOpen && (
          <ReminderSheet
            enquiryId={enquiry.id}
            update={update}
            onClose={() => setSheetOpen(false)}
          />
        )}
      </OverlayPresence>
    </section>
  )
}

function ReminderSheet({
  enquiryId,
  update,
  onClose,
}: {
  enquiryId: string
  update: ReturnType<typeof useUpdateEnquiry>
  onClose: () => void
}) {
  const ids = useId()
  const toast = useToast()
  const [now] = useState(() => new Date())
  const [day, setDay] = useState(() => dayValue(new Date(now.getTime() + 24 * 60 * 60 * 1000)))
  const [time, setTime] = useState("10:00")
  const [error, setError] = useState<string | undefined>()
  const options = quickReminders(now)

  const send = (at: Date, close: () => void) => {
    if (update.isPending) return
    if (!inReminderRange(at, new Date())) {
      setError(FOLLOW_UP_RANGE_MESSAGE)
      return
    }
    setError(undefined)
    update.mutate(
      { enquiryId, body: { follow_up_at: at.toISOString() } },
      {
        onSuccess: () => {
          toast.show({ title: "Reminder set", variant: "success", position: "top-center" })
          void settleViewport()
          close()
        },
        onError: (err) => {
          // A plan refusal has opened the upgrade sheet already.
          if (isPlanError(err)) return
          const field = pageFieldErrors(err).follow_up_at
          if (field) {
            setError(field)
            return
          }
          toast.show({
            title: "Couldn't set the reminder",
            message: getApiErrorMessage(err),
            variant: "error",
            position: "top-center",
          })
        },
      }
    )
  }

  const setCustom = (close: () => void) => {
    const at = customReminderAt(day, time)
    if (!at) {
      setError("Choose a date and a time.")
      return
    }
    send(at, close)
  }

  return (
    <PageSheet
      title="Remind me"
      onClose={onClose}
      footer={(close) => (
        <Button variant="brand" fullWidth loading={update.isPending} onClick={() => setCustom(close)}>
          Set reminder
        </Button>
      )}
    >
      {(close) => (
        <div className={styles.sheetBody}>
          <ul className={styles.quick} aria-label="Quick picks">
            {options.map((option) => (
              <li key={option.key}>
                <button
                  type="button"
                  className={styles.quickButton}
                  disabled={update.isPending}
                  onClick={() => send(option.at, close)}
                >
                  <span className={styles.quickLabel}>{option.label}</span>
                  {option.hint && <span className={styles.quickHint}>{option.hint}</span>}
                </button>
              </li>
            ))}
          </ul>

          <section aria-labelledby={`${ids}-custom`} className={styles.custom}>
            <h3 id={`${ids}-custom`} className={styles.customTitle}>
              Custom
            </h3>
            <div className={styles.customFields}>
              <PageTextField
                id={`${ids}-day`}
                label="Date"
                type="date"
                value={day}
                min={dayValue(now)}
                max={lastReminderDay(now)}
                onChange={(event) => {
                  setDay(event.target.value)
                  setError(undefined)
                }}
              />
              <PageTextField
                id={`${ids}-time`}
                label="Time"
                type="time"
                value={time}
                onChange={(event) => {
                  setTime(event.target.value)
                  setError(undefined)
                }}
              />
            </div>
            {error && (
              <p className={styles.error} role="alert">
                <Icon icon="mdi:alert-circle-outline" width={14} height={14} aria-hidden="true" />
                {error}
              </p>
            )}
            <p className={styles.hint}>In your phone&apos;s time. Up to 90 days ahead.</p>
          </section>
        </div>
      )}
    </PageSheet>
  )
}
