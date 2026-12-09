// ─────────────────────────────────────────────────────────────
// Training → set up (goals, spaces, week). A focused route.
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import TrainingSetup from "@/features/training/components/TrainingSetup/TrainingSetup"

export default function TrainingSetupRoute() {
    return (
        <PlayersOnly title="Training">
            <TrainingSetup />
        </PlayersOnly>
    )
}
