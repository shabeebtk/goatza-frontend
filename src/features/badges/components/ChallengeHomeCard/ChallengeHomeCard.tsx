"use client"

/**
 * The Training home's "Challenge" card, after the week card and before the
 * badges card. It reads the home payload's `challenge` (a running one only):
 *
 * - joined: the name, a bar, "6 / 12 sessions" and "12 days left";
 * - completed: the name, "Completed" with the earned medal;
 * - promo (not joined): the name, its description on one line, and an
 *   inline Join.
 *
 * "See all challenges" opens /challenges. Null (none, or the server's read
 * failed) draws nothing: the home never fails because of a challenge.
 */

import { useId } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import { ProgramBar } from "@/features/training/components/ProgramCard/ProgramCard"

import {
    CHALLENGE_FALLBACK_ICON,
    challengeProgress,
    challengeProgressLine,
    challengeStatus,
    challengeTimeLine,
} from "../../challengeFormat"
import { useJoinChallenge } from "../../hooks/useChallenges"
import type { ChallengeView } from "../../types"
import BadgeMedal from "../BadgeMedal/BadgeMedal"
import { challengeHref } from "../ChallengeCard/ChallengeCard"
import styles from "./ChallengeHomeCard.module.css"

export default function ChallengeHomeCard({ challenge }: { challenge: ChallengeView | null | undefined }) {
    const join = useJoinChallenge()
    // The home mounts the card twice (inline and in the rail), so the heading's id is per mount.
    const titleId = useId()
    if (!challenge) return null

    const status = challengeStatus(challenge)
    const progressLine = challengeProgressLine(challenge)

    return (
        <section className={styles.card} data-status={status} aria-labelledby={titleId}>
            <h2 id={titleId} className={styles.title}>
                <Icon icon="mdi:flag-checkered" width={18} height={18} aria-hidden="true" />
                Challenge
            </h2>

            <div className={styles.row}>
                {status === "completed" && challenge.badge ? (
                    <span className={styles.medal} aria-hidden="true">
                        <BadgeMedal
                            icon={challenge.badge.icon}
                            tier={challenge.badge.tier || "gold"}
                            name={challenge.badge.name}
                            size="sm"
                        />
                    </span>
                ) : (
                    <span className={styles.icon} aria-hidden="true">
                        <Icon icon={challenge.icon || CHALLENGE_FALLBACK_ICON} width={22} height={22} />
                    </span>
                )}
                <div className={styles.text}>
                    <Link href={challengeHref(challenge.slug)} className={styles.name}>
                        {challenge.name}
                    </Link>
                    {status === "open" && challenge.description && (
                        <p className={styles.description}>{challenge.description}</p>
                    )}
                    {status === "joined" && <p className={styles.timeLine}>{challengeTimeLine(challenge)}</p>}
                    {status === "completed" && (
                        <p className={styles.done}>
                            <Icon icon="mdi:check-circle" width={16} height={16} aria-hidden="true" />
                            Completed
                        </p>
                    )}
                </div>
                {status === "open" && (
                    <Button
                        variant="outline"
                        className={styles.join}
                        loading={join.isPending}
                        onClick={() => join.mutate(challenge.slug)}
                        aria-label={`Join ${challenge.name}`}
                    >
                        Join
                    </Button>
                )}
            </div>

            {status === "joined" && (
                <div className={styles.progress}>
                    <ProgramBar value={challengeProgress(challenge.value, challenge.target)} label={progressLine} size="sm" />
                    <span className={styles.progressLine}>{progressLine}</span>
                </div>
            )}

            <Link href="/challenges" className={styles.seeAll}>
                See all challenges
                <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
            </Link>
        </section>
    )
}
