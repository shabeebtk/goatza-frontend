// /scouting/compare?ids=a,b,c — two or three watchlist players side by side.

import { Suspense } from "react"
import type { Metadata } from "next"

import ComparePage from "@/features/scouting/components/ComparePage/ComparePage"
import ScoutsOnly from "@/features/scouting/components/ScoutsOnly/ScoutsOnly"

export const metadata: Metadata = {
  title: "Compare players · Goatza",
}

export default function CompareRoute() {
  return (
    <ScoutsOnly title="Compare">
      <Suspense fallback={null}>
        <ComparePage />
      </Suspense>
    </ScoutsOnly>
  )
}
