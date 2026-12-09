// ─────────────────────────────────────────────────────────────
// Challenges → one challenge: its dates, reward, progress, Join / Leave
// ─────────────────────────────────────────────────────────────

import ChallengeDetail from "@/features/badges/components/ChallengeDetail/ChallengeDetail"
import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"

interface Props {
    params: Promise<{ slug: string }>
}

export default async function ChallengeRoute({ params }: Props) {
    const { slug } = await params
    return (
        <PlayersOnly title="Challenges">
            <ChallengeDetail key={slug} slug={slug} />
        </PlayersOnly>
    )
}
