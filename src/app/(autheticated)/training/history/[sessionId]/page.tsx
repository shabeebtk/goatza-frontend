// ─────────────────────────────────────────────────────────────
// Training → one session, read
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import SessionDetail from "@/features/training/components/SessionDetail/SessionDetail"

interface Props {
    params: Promise<{ sessionId: string }>
}

export default async function SessionDetailRoute({ params }: Props) {
    const { sessionId } = await params
    return (
        <PlayersOnly title="Training">
            <SessionDetail key={sessionId} sessionId={sessionId} />
        </PlayersOnly>
    )
}
