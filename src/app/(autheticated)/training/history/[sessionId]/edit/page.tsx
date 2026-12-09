// ─────────────────────────────────────────────────────────────
// Training → edit a session (focused)
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import SessionEditor from "@/features/training/components/SessionEditor/SessionEditor"

interface Props {
    params: Promise<{ sessionId: string }>
}

export default async function EditSessionRoute({ params }: Props) {
    const { sessionId } = await params
    return (
        <PlayersOnly title="Training">
            <SessionEditor key={sessionId} mode="edit" sessionId={sessionId} />
        </PlayersOnly>
    )
}
