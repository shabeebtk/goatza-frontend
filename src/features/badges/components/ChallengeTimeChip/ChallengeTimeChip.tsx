/**
 * A challenge's time as a chip: "9 days left", "Last day", "Starts in 3 days",
 * "Ended". The words are challengeTimeLine's (the one wording every challenge
 * surface uses); the tone is challengeTimeTone's: urgent (red) on the last two
 * days, quiet once over.
 *
 * `surface="dark"` is the same chip on the challenge page's hero, which is dark
 * in both themes.
 */

import { challengeTimeLine, challengeTimeTone } from "../../challengeFormat"
import type { ChallengeView } from "../../types"
import styles from "./ChallengeTimeChip.module.css"

export default function ChallengeTimeChip({
    challenge,
    surface = "theme",
    className,
}: {
    challenge: Pick<ChallengeView, "days_left" | "starts_in_days">
    surface?: "theme" | "dark"
    className?: string
}) {
    return (
        <span
            className={[styles.chip, className].filter(Boolean).join(" ")}
            data-tone={challengeTimeTone(challenge)}
            data-surface={surface}
        >
            {challengeTimeLine(challenge)}
        </span>
    )
}
