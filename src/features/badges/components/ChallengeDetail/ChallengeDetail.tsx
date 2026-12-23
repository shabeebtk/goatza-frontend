"use client"

/**
 * /challenges/[slug]: one challenge. A dark hero on the pitch artwork (dark
 * in both themes): the reward badge as a large medal, ringed with the
 * player's progress while joined, the name, the time chip, the dates and
 * "12 players in". Below it, what it asks; the reward (its badge as a gold
 * medal, the not-earned look until completed); and the player's place:
 *
 * - not joined → "Join challenge" (primary);
 * - joined → the bar, "6 / 12 sessions", "Joined 3 Jan 2027", and a quiet
 *   "Leave challenge" that asks first (not once it is over);
 * - completed → "Completed 20 Jan 2027" with the earned medal, no leave.
 *
 * A join that completes it at once (the player was already past the target)
 * shows the BadgesEarnedCard in the reward's place, which marks the badge
 * seen. The one 404 is "This challenge isn't available."
 */

import { useState } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import { BackHeader, Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { ProgramBar } from "@/features/training/components/ProgramCard/ProgramCard"

import { formatEarnedDate } from "../../badgeFormat"
import {
    canJoin,
    canLeave,
    challengeDates,
    challengeProgress,
    challengeProgressLine,
    challengeStatus,
    participantsLine,
} from "../../challengeFormat"
import { useChallenge, useJoinChallenge, useLeaveChallenge } from "../../hooks/useChallenges"
import type { ChallengeView, NewBadge } from "../../types"
import BadgeMedal from "../BadgeMedal/BadgeMedal"
import BadgesEarnedCard from "../BadgesEarnedCard/BadgesEarnedCard"
import ChallengeMedal from "../ChallengeMedal/ChallengeMedal"
import ChallengeTimeChip from "../ChallengeTimeChip/ChallengeTimeChip"
import styles from "./ChallengeDetail.module.css"

export const CHALLENGE_NOT_FOUND = "This challenge isn't available."

export default function ChallengeDetail({ slug }: { slug: string }) {
    const query = useChallenge(slug)

    if (query.data === undefined) {
        if (query.isError) {
            return (
                <div className={styles.page}>
                    <BackHeader title="Challenge" fallback="/challenges" />
                    <div className={styles.calm} role="status">
                        <Icon icon="mdi:cloud-off-outline" width={28} height={28} aria-hidden="true" />
                        <p>Couldn&apos;t load this challenge.</p>
                        <button type="button" className={styles.quietBtn} onClick={() => void query.refetch()}>
                            Try again
                        </button>
                    </div>
                </div>
            )
        }
        return (
            <div className={styles.page} aria-busy="true">
                <BackHeader title="Challenge" fallback="/challenges" />
                <span className={styles.skeleton} data-hero="" aria-hidden="true" data-testid="challenge-detail-skeleton" />
                <span className={styles.skeleton} aria-hidden="true" />
            </div>
        )
    }

    if (query.data === null) {
        return (
            <div className={styles.page}>
                <BackHeader title="Challenge" fallback="/challenges" />
                <div className={styles.calm}>
                    <Icon icon="mdi:flag-remove-outline" width={28} height={28} aria-hidden="true" />
                    <p>{CHALLENGE_NOT_FOUND}</p>
                    <Link href="/challenges" className={styles.quietBtn}>
                        See all challenges
                    </Link>
                </div>
            </div>
        )
    }

    return <ChallengeBody challenge={query.data} />
}

function ChallengeBody({ challenge }: { challenge: ChallengeView }) {
    const { show } = useToast()
    const join = useJoinChallenge({ announce: false })
    const leave = useLeaveChallenge()
    const [earned, setEarned] = useState<NewBadge[]>([])
    const [confirmLeave, setConfirmLeave] = useState(false)

    const status = challengeStatus(challenge)
    const progressLine = challengeProgressLine(challenge)
    const badge = challenge.badge

    const onJoin = () => {
        if (join.isPending) return
        join.mutate(challenge.slug, {
            onSuccess: (answer) => {
                if (answer.new_badges.length > 0) setEarned(answer.new_badges)
            },
        })
    }

    const onLeave = () => {
        if (leave.isPending) return
        leave.mutate(challenge.slug, {
            onSuccess: () => {
                setConfirmLeave(false)
                show({ title: `You left ${challenge.name}`, variant: "success" })
            },
            onError: () => setConfirmLeave(false),
        })
    }

    return (
        <div className={styles.page}>
            <BackHeader title="Challenge" fallback="/challenges" />

            {/* Who is in it is a number, never faces: a challenge is joined
                by strangers, and their avatars are not this page's to show. */}
            <section className={styles.hero} aria-labelledby="challenge-name">
                <DefaultArt variant="cover" seed={challenge.id} />
                <div className={styles.heroInner}>
                    <ChallengeMedal
                        challenge={challenge}
                        size="lg"
                        celebrate={earned.length > 0}
                        className={styles.heroMedal}
                    />
                    <h1 id="challenge-name" className={styles.name}>
                        {challenge.name}
                    </h1>
                    <ChallengeTimeChip challenge={challenge} surface="dark" />
                    <p className={styles.when}>{challengeDates(challenge.starts_on, challenge.ends_on)}</p>
                    <p className={styles.players}>
                        <Icon icon="mdi:account-group-outline" width={18} height={18} aria-hidden="true" />
                        {participantsLine(challenge.participants)} in
                    </p>
                </div>
            </section>

            {challenge.description && <p className={styles.description}>{challenge.description}</p>}

            {earned.length > 0 ? (
                <BadgesEarnedCard badges={earned} />
            ) : (
                badge && (
                    <section className={styles.card} aria-labelledby="challenge-reward">
                        <h2 id="challenge-reward" className={styles.cardTitle}>
                            Reward
                        </h2>
                        <div className={styles.reward}>
                            <BadgeMedal
                                icon={badge.icon}
                                tier={status === "completed" ? badge.tier || "gold" : null}
                                name={badge.name}
                                size="md"
                                progress={challenge.joined ? challengeProgress(challenge.value, challenge.target) : 0}
                            />
                            <p className={styles.rewardText}>
                                {status === "completed"
                                    ? `You earned the ${badge.name} badge`
                                    : `Earn the ${badge.name} badge`}
                            </p>
                        </div>
                    </section>
                )
            )}

            {challenge.joined && (
                <section className={styles.card} aria-labelledby="challenge-progress">
                    <h2 id="challenge-progress" className={styles.cardTitle}>
                        Your progress
                    </h2>
                    {status === "completed" ? (
                        <p className={styles.completed}>
                            <Icon icon="mdi:check-circle" width={20} height={20} aria-hidden="true" />
                            Completed {formatEarnedDate(challenge.completed_at)}
                        </p>
                    ) : (
                        <>
                            <ProgramBar value={challengeProgress(challenge.value, challenge.target)} label={progressLine} />
                            <p className={styles.progressLine}>{progressLine}</p>
                        </>
                    )}
                    {challenge.joined_at && (
                        <p className={styles.joinedOn}>Joined {formatEarnedDate(challenge.joined_at)}</p>
                    )}
                </section>
            )}

            {canJoin(challenge) && (
                <Button fullWidth size="lg" loading={join.isPending} onClick={onJoin}>
                    Join challenge
                </Button>
            )}

            {canLeave(challenge) && (
                <button type="button" className={styles.leave} onClick={() => setConfirmLeave(true)}>
                    Leave challenge
                </button>
            )}

            <ConfirmDialog
                open={confirmLeave}
                title={`Leave ${challenge.name}?`}
                message="Your sessions still count if you join again before it ends."
                confirmLabel={leave.isPending ? "Leaving…" : "Leave challenge"}
                cancelLabel="Stay in"
                tone="danger"
                onConfirm={onLeave}
                onCancel={() => {
                    if (!leave.isPending) setConfirmLeave(false)
                }}
            />
        </div>
    )
}
