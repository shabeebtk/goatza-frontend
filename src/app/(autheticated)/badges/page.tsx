// ─────────────────────────────────────────────────────────────
// Badges — every badge the signed-in player can earn, and what they have
// ─────────────────────────────────────────────────────────────

import BadgesPage from "@/features/badges/components/BadgesPage/BadgesPage"
import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"

export default function BadgesRoute() {
    return (
        <PlayersOnly title="Badges">
            <BadgesPage />
        </PlayersOnly>
    )
}
