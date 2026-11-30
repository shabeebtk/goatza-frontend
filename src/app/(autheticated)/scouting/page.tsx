// ─────────────────────────────────────────────────────────────
// The scout's workspace (see features/scouting). /coaching renders the same
// workspace for a coach, titled "Coaching".
// ─────────────────────────────────────────────────────────────

import { Suspense } from "react"
import type { Metadata } from "next"

import ScoutingWorkspace from "@/features/scouting/components/ScoutingWorkspace/ScoutingWorkspace"
import ScoutsOnly from "@/features/scouting/components/ScoutsOnly/ScoutsOnly"

export const metadata: Metadata = {
  title: "Scouting · Goatza",
}

export default function ScoutingRoute() {
  // The filters are read with useSearchParams, which needs a Suspense boundary.
  return (
    <ScoutsOnly title="Scouting">
      <Suspense fallback={null}>
        <ScoutingWorkspace title="Scouting" />
      </Suspense>
    </ScoutsOnly>
  )
}
