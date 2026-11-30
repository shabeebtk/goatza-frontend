// /scouting/lists/[listId]/report?sort= — a list as a printable report (Pro).

import { Suspense } from "react"
import type { Metadata } from "next"

import ReportPage from "@/features/scouting/components/ReportPage/ReportPage"
import ScoutsOnly from "@/features/scouting/components/ScoutsOnly/ScoutsOnly"

export const metadata: Metadata = {
  title: "Watchlist report · Goatza",
}

export default async function ReportRoute({ params }: { params: Promise<{ listId: string }> }) {
  const { listId } = await params
  return (
    <ScoutsOnly title="Report">
      <Suspense fallback={null}>
        <ReportPage listId={listId} />
      </Suspense>
    </ScoutsOnly>
  )
}
