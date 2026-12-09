// ─────────────────────────────────────────────────────────────
// Training → edit a routine (focused)
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import RoutineBuilder from "@/features/training/components/RoutineBuilder/RoutineBuilder"

interface Props {
    params: Promise<{ routineId: string }>
}

export default async function EditRoutineRoute({ params }: Props) {
    const { routineId } = await params
    return (
        <PlayersOnly title="Training">
            <RoutineBuilder key={routineId} routineId={routineId} />
        </PlayersOnly>
    )
}
