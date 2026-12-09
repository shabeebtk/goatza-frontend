// ─────────────────────────────────────────────────────────────
// Training → one program: its weeks and days, Start / Start Day N
// ─────────────────────────────────────────────────────────────

import PlayersOnly from "@/features/matchDiary/components/PlayersOnly/PlayersOnly"
import ProgramDetail from "@/features/training/components/ProgramDetail/ProgramDetail"

interface Props {
    params: Promise<{ programId: string }>
}

export default async function ProgramRoute({ params }: Props) {
    const { programId } = await params
    return (
        <PlayersOnly title="Training">
            <ProgramDetail key={programId} programId={programId} />
        </PlayersOnly>
    )
}
