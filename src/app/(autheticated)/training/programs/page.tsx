// ─────────────────────────────────────────────────────────────
// Training → programs: Goatza's multi-week programs
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import ProgramsList from "@/features/training/components/ProgramsList/ProgramsList"

export default function ProgramsRoute() {
    return (
        <PlayersOnly title="Training">
            <ProgramsList />
        </PlayersOnly>
    )
}
