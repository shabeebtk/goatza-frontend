// ─────────────────────────────────────────────────────────────
// Training → one exercise: how to, media, bests, history
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import ExerciseDetail from "@/features/training/components/ExerciseDetail/ExerciseDetail"

interface Props {
    params: Promise<{ exerciseId: string }>
}

export default async function ExerciseRoute({ params }: Props) {
    const { exerciseId } = await params
    return (
        <PlayersOnly title="Training">
            <ExerciseDetail key={exerciseId} exerciseId={exerciseId} />
        </PlayersOnly>
    )
}
