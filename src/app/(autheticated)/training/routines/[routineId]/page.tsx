// ─────────────────────────────────────────────────────────────
// Training → one routine: its items, Start, Edit / Save a copy
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import RoutineDetail from "@/features/training/components/RoutineDetail/RoutineDetail"

interface Props {
    params: Promise<{ routineId: string }>
}

export default async function RoutineRoute({ params }: Props) {
    const { routineId } = await params
    return (
        <PlayersOnly title="Training">
            <RoutineDetail key={routineId} routineId={routineId} />
        </PlayersOnly>
    )
}
