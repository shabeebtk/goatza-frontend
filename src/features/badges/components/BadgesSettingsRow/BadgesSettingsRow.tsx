"use client"

/**
 * Settings → Privacy, for players: "Show badges on my profile", right after the
 * Training row. The same switch as the one on /badges (an optimistic PATCH
 * that rolls back with a toast). On while it loads: that is the default, so
 * the row never flickers off and back.
 */

import { SettingsToggleRow } from "@/features/settings/components/SettingsMenu/SettingsMenu"

import { useBadgeSettings, useUpdateBadgeSettings } from "../../hooks/useBadges"

export default function BadgesSettingsRow() {
    const settings = useBadgeSettings()
    const update = useUpdateBadgeSettings()

    return (
        <SettingsToggleRow
            icon="mdi:medal-outline"
            label="Show badges on my profile"
            description="Signed-in people see the badges you've earned"
            checked={settings.data?.show_on_profile ?? true}
            busy={update.isPending}
            onChange={(next) => update.mutate({ show_on_profile: next })}
        />
    )
}
