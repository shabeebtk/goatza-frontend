// ─────────────────────────────────────────────────────────────
// Season report — one year of the diary, ready to print
// ─────────────────────────────────────────────────────────────

import { Suspense } from "react"

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import SeasonReportPage from "@/features/matchDiary/components/SeasonReportPage/SeasonReportPage"

export default function SeasonReportRoute() {
    return (
        <PlayersOnly title="Season report">
            {/* It reads ?season= with useSearchParams. */}
            <Suspense fallback={null}>
                <SeasonReportPage />
            </Suspense>
        </PlayersOnly>
    )
}
