"use client"

/**
 * SettingsPage — the account menu.
 *
 * Deliberately a list of sections of rows rather than bespoke blocks: every
 * new setting is one <SettingsRow> in the right section, and a section that
 * has no rows yet renders nothing at all. The org-admin menu
 * (OrgSettingsPage) is built from the same pieces.
 */

import { useState } from "react"

import { BackHeader } from "@/shared/components/ui"
import { LOGOUT_CONFIRM, useLogout } from "@/features/auth/hooks/useLogout"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import ProblemReportSheet from "@/features/support/components/ProblemReportSheet/ProblemReportSheet"
import { useMyProfile } from "@/features/profile/hooks/useProfileQueries"
import { profileUrl } from "@/shared/services/profileUrl"
import { useThemeStore } from "@/store/theme.store"
import { useAuthStore } from "@/store/auth.store"
import { ORG_PERMISSIONS, hasOrgPermission } from "@/shared/permissions/orgPermissions"
import type { Theme } from "@/store/theme.store"
import { useTogglePublicProfile } from "./hooks/usePrivacySettings"
import {
  useProfileViewSettings,
  useSetPrivateBrowsing,
} from "@/features/profileViews/hooks/useProfileViews"
import { privateBrowsingDescription } from "@/features/profileViews/copy"
import LegalSettingsSection from "@/features/legal/components/LegalSettingsSection"
import PlanSettingsRow from "@/features/plans/components/PlanSettingsRow/PlanSettingsRow"
import BoostsSettingsRow from "@/features/boosts/components/BoostsSettingsRow/BoostsSettingsRow"
import BadgesSettingsRow from "@/features/badges/components/BadgesSettingsRow/BadgesSettingsRow"
import DeleteAccountSection from "./components/DeleteAccountSection/DeleteAccountSection"
import ProfileLinkRow from "./components/SettingsMenu/ProfileLinkRow"
import InstallAppRow from "./components/SettingsMenu/InstallAppRow"
import {
  SettingsActionRow,
  SettingsChoiceRow,
  SettingsRow,
  SettingsRows,
  SettingsSection,
  SettingsToggleRow,
} from "./components/SettingsMenu/SettingsMenu"
import styles from "./SettingsPage.module.css"

export default function SettingsPage() {
  const logout = useLogout()
  const { data: profile } = useMyProfile()
  const togglePublic = useTogglePublicProfile()
  const [reportOpen, setReportOpen] = useState(false)
  // Log out asks first, here as everywhere else: it is one tap from the end
  // of a session, and this row sits next to "Delete account".
  const [logoutAsk, setLogoutAsk] = useState(false)

  // Public by default, and that is also the right optimistic answer while the
  // profile is still loading — the row must not flicker "off" and back.
  const isPublic = profile?.is_public_profile ?? true

  // The theme is device-local state (localStorage, no API), so this is a plain
  // store read with no mutation and no busy state. It is also hydration-safe:
  // the store reports its default (light) for the server render and the
  // hydration pass and the stored value only once React is mounted, so the
  // server markup and the first client render agree on the switch.
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)

  // Two kinds of notification setting so far: a player's trial alerts, and
  // the enquiry emails of someone who handles a page's enquiries (a
  // permission, never a role). The row shows for either.
  const handlesEnquiries = useAuthStore((s) =>
    s.organizations.some((org) => hasOrgPermission(org, ORG_PERMISSIONS.ENQUIRIES_MANAGE))
  )
  const storeRole = useAuthStore((s) => s.user?.role)
  const role = profile?.role ?? storeRole
  const isPlayer = role === "player"

  // Browse privately: the person's own switch, never shown while acting as an
  // org (whose views are always named).
  const isPerson = useAuthStore((s) => s.actorType === "user")
  const viewSettings = useProfileViewSettings(isPerson)
  const setPrivateBrowsing = useSetPrivateBrowsing()

  return (
    <div className={styles.page}>
      <BackHeader title="Settings" fallback="/home" />

      <SettingsSection title="Account">
        {/* Email first: it is the sign-in identifier, so it is the row people
            come to this section looking for. The subtitle is what they need to
            recognise the account, and it is already on the profile payload. */}
        <SettingsRow
          href="/settings/email"
          icon="mdi:email-outline"
          label="Email address"
          description={profile?.email}
        />
        <SettingsRow
          href="/settings/phone"
          icon="mdi:phone-outline"
          label="Phone number"
        />
        <SettingsRow
          href="/settings/password"
          icon="mdi:lock-outline"
          label="Change password"
        />
        {(isPlayer || handlesEnquiries) && (
          <SettingsRow
            href="/settings/notifications"
            icon="mdi:bell-cog-outline"
            label="Notifications"
          />
        )}
        <PlanSettingsRow audience="person" label="Plan & billing" />
        <BoostsSettingsRow />
      </SettingsSection>

      {/* Straight after Account and before Privacy: it is about how the app
          looks on THIS device, not about what other people can see. Light is
          the default whatever the phone is set to — the OS theme is not
          consulted anywhere. */}
      <SettingsSection title="Appearance">
        <SettingsChoiceRow<Theme>
          icon="mdi:theme-light-dark"
          label="Theme"
          value={theme}
          options={[
            { value: "light", label: "Light", icon: "mdi:white-balance-sunny" },
            { value: "dark", label: "Dark", icon: "mdi:weather-night" },
          ]}
          onChange={setTheme}
        />
      </SettingsSection>

      <SettingsSection title="Privacy">
        <SettingsToggleRow
          icon="mdi:earth"
          label="Public profile"
          description="Anyone can view your profile without logging in"
          checked={isPublic}
          busy={togglePublic.isPending}
          onChange={(next) => togglePublic.mutate(next)}
        />
        {/* Only when it's on — a link that 404s is worse than no link. */}
        {isPublic && profile?.username && (
          <ProfileLinkRow url={profileUrl(profile.username, "user")} />
        )}

        {/* Directly under the toggle it depends on: the CV only resolves when
            the profile is public too, and the two settings being adjacent is
            the cheapest way to make that obvious. Players only — a coach or
            scout has a profile, not a CV, and the endpoint behind this row
            answers 403 for them. */}
        {profile?.role === "player" && (
          <SettingsRow
            href="/settings/cv"
            icon="mdi:file-account-outline"
            label="Sports CV"
          />
        )}

        {/* Beside the CV row because they are the same kind of decision —
            "which part of my record do other people get to read" — even though
            they answer to different audiences: the CV faces logged-out
            visitors, the diary summary is in-app only. Players only, same as
            the CV; the endpoint behind this row answers 403 to anyone else. */}
        {profile?.role === "player" && (
          <SettingsRow
            href="/settings/match-diary"
            icon="mdi:notebook-outline"
            label="Match diary"
          />
        )}
        {profile?.role === "player" && (
          <SettingsRow
            href="/settings/training"
            icon="mdi:arm-flex-outline"
            label="Training"
            description="Goals, units, timers and reminders"
          />
        )}
        {/* Right after Training: badges are earned there. Players only; the
            endpoint answers 403 to anyone else. */}
        {profile?.role === "player" && <BadgesSettingsRow />}
        {/* Browse profiles privately: the people you look at see your kind
            and place ("A player from Kerala"), never your name. */}
        {isPerson && (
          <SettingsToggleRow
            icon="mdi:incognito"
            label="Browse profiles privately"
            description={privateBrowsingDescription(role)}
            checked={viewSettings.data?.private_browsing ?? false}
            busy={setPrivateBrowsing.isPending}
            onChange={(next) => setPrivateBrowsing.mutate(next)}
          />
        )}

        {/* Last in Privacy, and deliberately here rather than under Content:
            blocking is about who may reach you, not about what you saved. */}
        <SettingsRow
          href="/settings/blocked"
          icon="mdi:account-cancel-outline"
          label="Blocked accounts"
        />
      </SettingsSection>

      <SettingsSection title="Content">
        {/* SETTINGS_CONTENT_ROWS */}
        <SettingsRow
          href="/settings/saved"
          icon="mdi:bookmark-outline"
          label="Saved posts"
        />
        <SettingsRow
          href="/settings/mentions"
          icon="mdi:at"
          label="Mentions"
        />
      </SettingsSection>

      {/* Above Legal because it is the one section somebody arrives here
          NEEDING — a broken screen is why they opened Settings — while the
          documents are reference material you go looking for. */}
      <SettingsSection title="Support">
        {/* /install, with the steps for this phone. On an iPhone it is also
            the only way to get notifications. Hidden inside the app. */}
        <InstallAppRow />
        {/* An action row, not a navigation one: it opens a sheet rather than
            going anywhere, so it carries no chevron to promise otherwise. */}
        <SettingsActionRow
          icon="mdi:flag-outline"
          label="Report a problem"
          onClick={() => setReportOpen(true)}
        />
      </SettingsSection>

      {/* Last section before the exit: the documents are reference material,
          not something you come to Settings to change. */}
      <LegalSettingsSection />

      {/* Its own card, under everything and in no section — logging out is
          not a setting. */}
      <SettingsRows>
        <SettingsActionRow
          icon="mdi:logout"
          label="Log out"
          onClick={() => setLogoutAsk(true)}
          destructive
        />
      </SettingsRows>

      {/* Below even log out. Both leave, but only one of them is permanent,
          and putting the reversible exit first is what keeps somebody reaching
          for "get me out of here" from landing on the wrong one. */}
      <DeleteAccountSection />

      {/* No `onReportAbuse`: Settings is reached from nothing in particular, so
          there is no target a moderation report could be about. The sheet
          falls back to pointing at the ⋯ menu, where there is one. */}
      {reportOpen && (
        <ProblemReportSheet onClose={() => setReportOpen(false)} />
      )}

      <ConfirmDialog
        open={logoutAsk}
        {...LOGOUT_CONFIRM}
        tone="danger"
        onConfirm={() => {
          setLogoutAsk(false)
          logout()
        }}
        onCancel={() => setLogoutAsk(false)}
      />
    </div>
  )
}
