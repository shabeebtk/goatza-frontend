// ─────────────────────────────────────────────────────────────
// Training → log a past session (focused)
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import SessionEditor from "@/features/training/components/SessionEditor/SessionEditor"

export default function LogSessionRoute() {
    return (
        <PlayersOnly title="Training">
            <SessionEditor mode="log" />
        </PlayersOnly>
    )
}
