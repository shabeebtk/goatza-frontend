"use client"

/**
 * /challenges: Goatza's goals with dates. Active, Upcoming (starting within
 * 30 days) and Past (ended ones the player joined), each section only when it
 * has a card. Nothing at all → "New challenges are on their way."
 *
 * Loading: skeleton cards. An error: a calm retry, never a wall.
 */

import { Icon } from "@iconify/react"

import { BackHeader } from "@/shared/components/ui"

import { useChallenges } from "../../hooks/useChallenges"
import type { ChallengesList, ChallengeView } from "../../types"
import ChallengeCard, { ChallengeCardSkeleton } from "../ChallengeCard/ChallengeCard"
import styles from "./ChallengesPage.module.css"

const SECTIONS: { key: keyof ChallengesList; label: string }[] = [
    { key: "active", label: "Active" },
    { key: "upcoming", label: "Upcoming" },
    { key: "past", label: "Past" },
]

export const EMPTY_CHALLENGES = "New challenges are on their way. Check back soon."

export default function ChallengesPage() {
    const query = useChallenges()
    const data = query.data

    if (!data) {
        if (query.isError) {
            return (
                <div className={styles.page}>
                    <BackHeader title="Challenges" fallback="/training" />
                    <div className={styles.retry} role="status">
                        <Icon icon="mdi:cloud-off-outline" width={28} height={28} aria-hidden="true" />
                        <p>Couldn&apos;t load challenges.</p>
                        <button type="button" className={styles.retryBtn} onClick={() => void query.refetch()}>
                            Try again
                        </button>
                    </div>
                </div>
            )
        }
        return (
            <div className={styles.page} aria-busy="true">
                <BackHeader title="Challenges" fallback="/training" />
                <div className={styles.list} aria-hidden="true">
                    {Array.from({ length: 3 }, (_, index) => (
                        <ChallengeCardSkeleton key={index} />
                    ))}
                </div>
            </div>
        )
    }

    const sections = SECTIONS.map((section) => ({ ...section, cards: data[section.key] })).filter(
        (section) => section.cards.length > 0,
    )

    return (
        <div className={styles.page}>
            <BackHeader title="Challenges" fallback="/training" />

            {sections.length === 0 ? (
                <div className={styles.empty}>
                    <span className={styles.emptyIcon} aria-hidden="true">
                        <Icon icon="mdi:flag-checkered" width={28} height={28} />
                    </span>
                    <p>{EMPTY_CHALLENGES}</p>
                </div>
            ) : (
                sections.map((section) => (
                    <ChallengeSection key={section.key} id={section.key} label={section.label} cards={section.cards} />
                ))
            )}
        </div>
    )
}

function ChallengeSection({ id, label, cards }: { id: string; label: string; cards: ChallengeView[] }) {
    return (
        <section className={styles.section} aria-labelledby={`challenges-${id}`}>
            <h2 id={`challenges-${id}`} className={styles.sectionTitle}>
                {label}
            </h2>
            <ul className={styles.list}>
                {cards.map((challenge) => (
                    <li key={challenge.id}>
                        <ChallengeCard challenge={challenge} />
                    </li>
                ))}
            </ul>
        </section>
    )
}
