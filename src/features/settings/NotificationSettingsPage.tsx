"use client"

/**
 * Settings → Notifications.
 *
 * Each section shows only to whoever it is for: a player's trial alerts and
 * training reminders (acting as themselves), then the enquiry emails of someone who handles a
 * page's enquiries (a permission, never a role). The enquiry emails' ?org=
 * link still lands on and rings its row.
 */

import { useMemo } from "react"

import { EnquiryEmailSettings } from "@/features/enquiries/components/EnquiryEmailSettingsPage/EnquiryEmailSettingsPage"
import { useMyProfile } from "@/features/profile/hooks/useProfileQueries"
import TrialAlertSettingsCard from "@/features/recruitments/components/TrialAlertSettingsCard/TrialAlertSettingsCard"
import TrainingReminderCard from "@/features/training/components/TrainingReminderCard/TrainingReminderCard"
import { BackHeader } from "@/shared/components/ui"
import { ORG_PERMISSIONS, hasOrgPermission } from "@/shared/permissions/orgPermissions"
import { useAuthStore } from "@/store/auth.store"
import styles from "./NotificationSettingsPage.module.css"

export default function NotificationSettingsPage() {
  const organizations = useAuthStore((s) => s.organizations)
  const isPerson = useAuthStore((s) => s.actorType === "user")
  const storeRole = useAuthStore((s) => s.user?.role)
  const { data: profile } = useMyProfile()

  const handlesEnquiries = useMemo(
    () => organizations.some((org) => hasOrgPermission(org, ORG_PERMISSIONS.ENQUIRIES_MANAGE)),
    [organizations]
  )
  const isPlayer = (profile?.role ?? storeRole) === "player"
  const showTrialAlerts = isPlayer && isPerson

  return (
    <div className={styles.page}>
      <BackHeader title="Notifications" fallback="/settings" />

      {showTrialAlerts && <TrialAlertSettingsCard />}
      {showTrialAlerts && <TrainingReminderCard />}
      {handlesEnquiries && <EnquiryEmailSettings />}

      {!showTrialAlerts && !handlesEnquiries && (
        <p className={styles.empty}>
          {isPlayer
            ? "Switch to your personal account to change your trial alerts and training reminders."
            : "There's nothing to set up here yet."}
        </p>
      )}
    </div>
  )
}
