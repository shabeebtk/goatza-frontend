// ─────────────────────────────────────────────────────────────
// The coach's workspace: the same watchlists as /scouting (see
// features/scouting), titled "Coaching".
// ─────────────────────────────────────────────────────────────

import { Suspense } from "react"
import type { Metadata } from "next"

import ScoutingWorkspace from "@/features/scouting/components/ScoutingWorkspace/ScoutingWorkspace"
import ScoutsOnly from "@/features/scouting/components/ScoutsOnly/ScoutsOnly"

export const metadata: Metadata = {
  title: "Coaching · Goatza",
}

export default function CoachingRoute() {
  return (
    <ScoutsOnly title="Coaching">
      <Suspense fallback={null}>
        <ScoutingWorkspace title="Coaching" />
      </Suspense>
    </ScoutsOnly>
  )
}
