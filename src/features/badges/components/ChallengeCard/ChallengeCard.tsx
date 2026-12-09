"use client"

/**
 * One challenge as a card on /challenges: the icon on a brand-tint disc, the
 * name, "1–31 Jan · 12 days left", "1,250 players", and the player's place in
 * it — a bar and "6 / 12 sessions" while joined, a check and "Completed" once
 * done, or an inline Join while it is open to them.
 *
 * The whole card opens the challenge's page: the name's link is stretched
 * over the card (`::after`), so the Join button is never inside a link.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import { ProgramBar } from "@/features/training/components/ProgramCard/ProgramCard"

import {
    CHALLENGE_FALLBACK_ICON,
    canJoin,
    challengeDates,
    challengeProgress,
    challengeProgressLine,
    challengeStatus,
    challengeTimeLine,
    participantsLine,
} from "../../challengeFormat"
import { useJoinChallenge } from "../../hooks/useChallenges"
import type { ChallengeView } from "../../types"
import styles from "./ChallengeCard.module.css"

export const challengeHref = (slug: string) => `/challenges/${encodeURIComponent(slug)}`

export default function ChallengeCard({ challenge }: { challenge: ChallengeView }) {
    const join = useJoinChallenge()
    const status = challengeStatus(challenge)
    const progressLine = challengeProgressLine(challenge)

    return (
        <article className={styles.card} data-status={status}>
            <span className={styles.icon} aria-hidden="true">
                <Icon icon={challenge.icon || CHALLENGE_FALLBACK_ICON} width={24} height={24} />
            </span>

            <div className={styles.body}>
                <h3 className={styles.name}>
                    <Link href={challengeHref(challenge.slug)} className={styles.link}>
                        {challenge.name}
                    </Link>
                </h3>
                <p className={styles.meta}>
                    {challengeDates(challenge.starts_on, challenge.ends_on)}
                    <span aria-hidden="true"> · </span>
                    <span className="sr-only">, </span>
                    {challengeTimeLine(challenge)}
                </p>
                <p className={styles.players}>
                    <Icon icon="mdi:account-group-outline" width={16} height={16} aria-hidden="true" />
                    {participantsLine(challenge.participants)}
                </p>

                {status === "joined" && (
                    <div className={styles.progress}>
                        <ProgramBar value={challengeProgress(challenge.value, challenge.target)} label={progressLine} size="sm" />
                        <span className={styles.progressLine}>{progressLine}</span>
                    </div>
                )}

                {status === "completed" && (
                    <p className={styles.done}>
                        <Icon icon="mdi:check-circle" width={18} height={18} aria-hidden="true" />
                        Completed
                    </p>
                )}
            </div>

            {canJoin(challenge) && (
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
        </article>
    )
}

/** The list's placeholder while it loads. */
export function ChallengeCardSkeleton() {
    return <span className={styles.skeleton} aria-hidden="true" data-testid="challenge-skeleton" />
}
