// ─────────────────────────────────────────────────────────────
// Media inbox — staff only, not linked anywhere. Everyone else gets
// the app's normal not-found (the server answers them with a 404).
// ─────────────────────────────────────────────────────────────

import type { Metadata } from "next"

import AdminInboxPage from "@/features/adminInbox/components/AdminInboxPage/AdminInboxPage"

// No title of its own: nothing about the tab or a link preview names it.
export const metadata: Metadata = {
    robots: { index: false, follow: false },
}

export default function AdminInboxRoute() {
    return <AdminInboxPage />
}
