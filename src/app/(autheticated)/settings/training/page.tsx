// ─────────────────────────────────────────────────────────────
// Settings → Training (goals, units, timers, reminders, privacy)
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import TrainingSettingsPage from "@/features/training/components/TrainingSettingsPage/TrainingSettingsPage"

export default function TrainingSettingsRoute() {
    return (
        <PlayersOnly title="Training">
            <TrainingSettingsPage />
        </PlayersOnly>
    )
}
