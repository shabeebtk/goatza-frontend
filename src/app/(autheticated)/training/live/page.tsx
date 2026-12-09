// ─────────────────────────────────────────────────────────────
// Training → the session in progress (focused)
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import LiveSession from "@/features/training/components/LiveSession/LiveSession"

export default function LiveSessionRoute() {
    return (
        <PlayersOnly title="Training">
            <LiveSession />
        </PlayersOnly>
    )
}
