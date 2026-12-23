"use client"

/**
 * One challenge as a card on /challenges: its reward badge as a medal (or its
 * icon on a brand-tint circle when it has none), the name with the time chip
 * top-right ("9 days left", red on the last two days; "Starts in 3 days";
 * "Ended"), the dates, "1,250 players", and the player's place in it: the
 * ring round the medal, a bar and "6 / 12 sessions" while joined, a green
 * "Completed" chip once done, or an inline Join while it is open to them.
 * Joined and running, the card's edge is brand green.
 *
 * The whole card opens the challenge's page: the name's link is stretched
 * over the card (`::after`), so the Join button is never inside a link.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import { ProgramBar } from "@/features/training/components/ProgramCard/ProgramCard"

import {
    canJoin,
    challengeDates,
    challengePhase,
    challengeProgress,
    challengeProgressLine,
    challengeStatus,
    participantsLine,
} from "../../challengeFormat"
import { useJoinChallenge } from "../../hooks/useChallenges"
import type { ChallengeView } from "../../types"
import ChallengeMedal from "../ChallengeMedal/ChallengeMedal"
import ChallengeTimeChip from "../ChallengeTimeChip/ChallengeTimeChip"
import styles from "./ChallengeCard.module.css"

export const challengeHref = (slug: string) => `/challenges/${encodeURIComponent(slug)}`

export default function ChallengeCard({ challenge }: { challenge: ChallengeView }) {
    const join = useJoinChallenge()
    const status = challengeStatus(challenge)
    const progressLine = challengeProgressLine(challenge)

    return (
        <article className={styles.card} data-status={status} data-phase={challengePhase(challenge)}>
            <ChallengeMedal challenge={challenge} size="md" />

            <div className={styles.body}>
                {/* The name first, the chip beside it: a screen reader hears
                    "January Kickoff, 9 days left, 1–31 Jan". */}
                <div className={styles.head}>
                    <h3 className={styles.name}>
                        <Link href={challengeHref(challenge.slug)} className={styles.link}>
                            {challenge.name}
                        </Link>
                    </h3>
                    <ChallengeTimeChip challenge={challenge} />
                </div>
                <p className={styles.meta}>{challengeDates(challenge.starts_on, challenge.ends_on)}</p>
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
                        <span className={styles.doneChip}>
                            <Icon icon="mdi:check" width={14} height={14} aria-hidden="true" />
                            Completed
                        </span>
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
