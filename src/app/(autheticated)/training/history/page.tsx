// ─────────────────────────────────────────────────────────────
// Training → history: sessions, calendar, bests (?tab=)
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import TrainingHistory from "@/features/training/components/TrainingHistory/TrainingHistory"

export default function TrainingHistoryRoute() {
    return (
        <PlayersOnly title="Training">
            <TrainingHistory />
        </PlayersOnly>
    )
}
