// ─────────────────────────────────────────────────────────────
// Training → new routine (focused); ?exercise=<id> starts with it
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import RoutineBuilder from "@/features/training/components/RoutineBuilder/RoutineBuilder"

export default function NewRoutineRoute() {
    return (
        <PlayersOnly title="Training">
            <RoutineBuilder />
        </PlayersOnly>
    )
}
