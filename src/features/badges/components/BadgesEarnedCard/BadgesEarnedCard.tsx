"use client"

/**
 * "Badge earned": the celebration on the session-done screen, right under the
 * big numbers. One card for the badges this save earned (the server's
 * `new_badges`, each at the highest tier it reached): the medal (celebrating),
 * "Committed · Silver" and "50 sessions"; with two or more, a horizontal row.
 *
 * Once it has been shown the badges are marked seen, so /badges doesn't
 * celebrate them a second time. An offline save has no server answer and so
 * no card: those badges arrive with the sync, as an in-app notification, and
 * as "New" on /badges.
 */

import { useEffect, useRef } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import { thresholdLine } from "../../badgeFormat"
import { useMarkBadgesSeen } from "../../hooks/useBadges"
import { tierLabel, type NewBadge } from "../../types"
import BadgeMedal from "../BadgeMedal/BadgeMedal"
import styles from "./BadgesEarnedCard.module.css"

export default function BadgesEarnedCard({ badges }: { badges: NewBadge[] }) {
    const { mutate: markSeen } = useMarkBadgesSeen()
    const marked = useRef(false)
    const keys = badges.map((badge) => badge.key).join(",")

    useEffect(() => {
        if (marked.current || !keys) return
        marked.current = true
        markSeen(keys.split(","))
    }, [keys, markSeen])

    if (badges.length === 0) return null
    const several = badges.length > 1

    return (
        <section className={styles.card} aria-labelledby="done-badges">
            <h2 id="done-badges" className={styles.title}>
                <Icon icon="mdi:medal" width={20} height={20} aria-hidden="true" />
                {several ? "Badges earned" : "Badge earned"}
            </h2>
            <ul className={styles.list} data-row={several ? "" : undefined}>
                {badges.map((badge) => (
                    <li key={badge.key} className={styles.item}>
                        <BadgeMedal icon={badge.icon} tier={badge.tier} name={badge.name} size="md" celebrate />
                        <span className={styles.text}>
                            <span className={styles.name}>
                                {badge.name} · {tierLabel(badge.tier)}
                            </span>
                            <span className={styles.threshold}>
                                {thresholdLine(badge.threshold, badge.unit, badge.unit_singular)}
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
            <Link href="/badges" className={styles.link}>
                See all badges
                <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
            </Link>
        </section>
    )
}
