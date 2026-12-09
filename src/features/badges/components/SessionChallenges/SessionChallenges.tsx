"use client"

/**
 * The done screen's "Challenges" block, under the program card: one row per
 * joined, running challenge the save counted towards (the server's
 * `challenges`).
 *
 * - going: "{name} · 6 / 12 sessions" with a thin bar;
 * - completed by THIS save (`completed_now`): "Challenge complete!" over the
 *   same line, with a small celebration as it comes in (none with reduced
 *   motion). Its badge is already in the BadgesEarnedCard above, so the
 *   medal isn't drawn twice;
 * - completed earlier: "{name} · Completed".
 *
 * Every row opens the challenge's page. An offline save has no server answer
 * and so no block.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import { ProgramBar } from "@/features/training/components/ProgramCard/ProgramCard"

import { challengeProgress, challengeProgressLine } from "../../challengeFormat"
import type { SessionChallenge } from "../../types"
import { challengeHref } from "../ChallengeCard/ChallengeCard"
import styles from "./SessionChallenges.module.css"

export default function SessionChallenges({ challenges }: { challenges: SessionChallenge[] }) {
    if (challenges.length === 0) return null

    return (
        <section className={styles.card} aria-labelledby="done-challenges">
            <h2 id="done-challenges" className={styles.eyebrow}>
                <Icon icon="mdi:flag-checkered" width={18} height={18} aria-hidden="true" />
                Challenges
            </h2>
            <ul className={styles.list}>
                {challenges.map((challenge) => (
                    <li key={challenge.id}>
                        <ChallengeRow challenge={challenge} />
                    </li>
                ))}
            </ul>
        </section>
    )
}

function ChallengeRow({ challenge }: { challenge: SessionChallenge }) {
    const line = challengeProgressLine(challenge)
    const href = challengeHref(challenge.slug)

    if (challenge.completed_now) {
        return (
            <Link href={href} className={styles.row} data-complete-now="">
                <span className={styles.headline}>
                    <Icon icon="mdi:check-circle" width={20} height={20} aria-hidden="true" />
                    Challenge complete!
                </span>
                <span className={styles.line}>
                    {challenge.name} · {line}
                </span>
                <ProgramBar value={1} label={line} size="sm" />
            </Link>
        )
    }

    if (challenge.completed) {
        return (
            <Link href={href} className={styles.row}>
                <span className={styles.line}>
                    {challenge.name} ·{" "}
                    <span className={styles.done}>
                        <Icon icon="mdi:check-circle" width={16} height={16} aria-hidden="true" />
                        Completed
                    </span>
                </span>
            </Link>
        )
    }

    return (
        <Link href={href} className={styles.row}>
            <span className={styles.line}>
                {challenge.name} · {line}
            </span>
            <ProgramBar value={challengeProgress(challenge.value, challenge.target)} label={line} size="sm" />
        </Link>
    )
}
