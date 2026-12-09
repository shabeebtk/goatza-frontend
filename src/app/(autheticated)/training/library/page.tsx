// ─────────────────────────────────────────────────────────────
// Training → the drill library (filters live in the query string)
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import TrainingLibrary from "@/features/training/components/TrainingLibrary/TrainingLibrary"

export default function TrainingLibraryRoute() {
    return (
        <PlayersOnly title="Training">
            <TrainingLibrary />
        </PlayersOnly>
    )
}
