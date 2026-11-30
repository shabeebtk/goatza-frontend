// ─────────────────────────────────────────────────────────────
// Who viewed your profile (the person's own; see features/profileViews)
// ─────────────────────────────────────────────────────────────
//
// Never shadows a vanity profile: a username cannot contain "-", so no
// app/[username] handle is ever "profile-views".

import { Suspense } from "react"
import type { Metadata } from "next"
import ProfileViewsPage from "@/features/profileViews/components/ProfileViewsPage/ProfileViewsPage"

export const metadata: Metadata = {
  title: "Profile views · Goatza",
}

export default function ProfileViewsRoute() {
  // ?days= is read with useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <ProfileViewsPage />
    </Suspense>
  )
}
