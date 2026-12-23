/**
 * A challenge's face: its reward badge as a BadgeMedal, or, for a challenge
 * with no badge, its own icon in a brand-tinted circle of the same size.
 *
 * - Completed: the badge earned, at its tier. A challenge's badge has only
 *   the top tier, so a payload that names none is drawn as gold (the same
 *   rule as the page's Reward card).
 * - Joined and still going: not earned, with the progress drawn round the
 *   ring (challengeProgress).
 * - Not joined: not earned, no ring.
 */

import { Icon } from "@iconify/react"

import { CHALLENGE_FALLBACK_ICON, challengeProgress, challengeStatus } from "../../challengeFormat"
import type { ChallengeView } from "../../types"
import BadgeMedal, { MEDAL_SIZES, type BadgeMedalSize } from "../BadgeMedal/BadgeMedal"
import styles from "./ChallengeMedal.module.css"

export default function ChallengeMedal({
    challenge,
    size = "md",
    celebrate = false,
    className,
}: {
    challenge: Pick<ChallengeView, "icon" | "badge" | "joined" | "completed_at" | "value" | "target">
    size?: BadgeMedalSize
    celebrate?: boolean
    className?: string
}) {
    const status = challengeStatus(challenge)
    const badge = challenge.badge

    if (!badge) {
        const px = MEDAL_SIZES[size]
        const iconPx = Math.round(px * 0.46)
        return (
            <span
                className={[styles.fallback, className].filter(Boolean).join(" ")}
                style={{ width: px, height: px }}
                data-medal="fallback"
                aria-hidden="true"
            >
                <Icon icon={challenge.icon || CHALLENGE_FALLBACK_ICON} width={iconPx} height={iconPx} />
            </span>
        )
    }

    return (
        <BadgeMedal
            icon={badge.icon}
            tier={status === "completed" ? badge.tier || "gold" : null}
            name={badge.name}
            size={size}
            progress={status === "joined" ? challengeProgress(challenge.value, challenge.target) : null}
            celebrate={celebrate}
            className={className}
        />
    )
}
