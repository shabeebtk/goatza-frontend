// ─────────────────────────────────────────────────────────────
// Settings → notifications (a player's trial alerts; the enquiry emails)
// ─────────────────────────────────────────────────────────────

import type { Metadata } from "next"
import NotificationSettingsPage from "@/features/settings/NotificationSettingsPage"

export const metadata: Metadata = {
  title: "Notifications · Goatza",
}

export default function NotificationSettingsRoute() {
  return <NotificationSettingsPage />
}
