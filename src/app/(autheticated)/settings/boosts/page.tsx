// ─────────────────────────────────────────────────────────────
// Settings → Boosts: the person's boosts, Active / Past
// ─────────────────────────────────────────────────────────────

import { Suspense } from "react"
import type { Metadata } from "next"
import BoostsPage from "@/features/boosts/components/BoostsPage/BoostsPage"

export const metadata: Metadata = {
  title: "Boosts · Goatza",
}

// BoostsPage reads ?status= with useSearchParams → needs a Suspense boundary.
export default function BoostsRoute() {
  return (
    <Suspense fallback={null}>
      <BoostsPage account={{ kind: "person" }} />
    </Suspense>
  )
}
