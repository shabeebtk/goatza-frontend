// ─────────────────────────────────────────────────────────────
// Challenges — Goatza's goals with dates: active, upcoming, past
// ─────────────────────────────────────────────────────────────

import ChallengesPage from "@/features/badges/components/ChallengesPage/ChallengesPage"
import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"

export default function ChallengesRoute() {
    return (
        <PlayersOnly title="Challenges">
            <ChallengesPage />
        </PlayersOnly>
    )
}
