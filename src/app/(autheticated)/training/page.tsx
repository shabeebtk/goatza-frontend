// ─────────────────────────────────────────────────────────────
// Training — the signed-in player's home: week, routines, library
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import TrainingHome from "@/features/training/components/TrainingHome/TrainingHome"
import OutboxSlot from "@/features/training/components/TrainingHomeSlots/OutboxSlot"
import StartSlot from "@/features/training/components/TrainingHomeSlots/StartSlot"

export default function TrainingRoute() {
    return (
        <PlayersOnly title="Training">
            <TrainingHome outboxSlot={<OutboxSlot />} startSlot={<StartSlot />} />
        </PlayersOnly>
    )
}
