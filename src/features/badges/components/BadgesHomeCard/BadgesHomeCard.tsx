"use client"

/**
 * The Training home's "Badges" card, after the week card: up to four earned
 * medals (best tier first), "{earned} of {total}", and the CLOSEST next tier
 * (the badge with the highest progress still below 1) with a thin bar. The
 * whole card opens /badges.
 *
 * Loading: a skeleton row. An error hides it: the training home must never
 * fail because of badges.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import { closestNext, nextLine } from "../../badgeFormat"
import { useMyBadges } from "../../hooks/useBadges"
import { TIERS, type BadgeView } from "../../types"
import BadgeMedal from "../BadgeMedal/BadgeMedal"
import styles from "./BadgesHomeCard.module.css"

export const HOME_MEDALS = 4

const rank = (tier: string | null) => (tier ? TIERS.indexOf(tier as (typeof TIERS)[number]) : -1)

/** The earned badges, gold first, then the page's order. */
export const earnedFirst = (badges: BadgeView[]): BadgeView[] =>
    badges
        .map((badge, index) => ({ badge, index }))
        .filter(({ badge }) => badge.tier)
        .sort((a, b) => rank(b.badge.tier) - rank(a.badge.tier) || a.index - b.index)
        .map(({ badge }) => badge)

export default function BadgesHomeCard() {
    const query = useMyBadges()
    const data = query.data

    if (!data) {
        if (query.isError) return null
        return <span className={styles.skeleton} aria-hidden="true" data-testid="badges-home-skeleton" />
    }

    const medals = earnedFirst(data.badges).slice(0, HOME_MEDALS)
    const next = closestNext(data.badges)

    return (
        <Link href="/badges" className={styles.card}>
            <span className={styles.top}>
                <span className={styles.title}>
                    <Icon icon="mdi:medal" width={18} height={18} aria-hidden="true" />
                    Badges
                </span>
                <span className={styles.count}>
                    {data.earned} of {data.total}
                </span>
                <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
            </span>

            {medals.length > 0 && (
                <span className={styles.medals} aria-hidden="true">
                    {medals.map((badge) => (
                        <BadgeMedal key={badge.key} icon={badge.icon} tier={badge.tier} name={badge.name} size="sm" />
                    ))}
                </span>
            )}

            {next && (
                <span className={styles.next}>
                    <span className={styles.nextText}>{nextLine(next)}</span>
                    <span className={styles.bar} aria-hidden="true">
                        <span
                            className={styles.barFill}
                            style={{ width: `${Math.round(Math.min(1, Math.max(0, next.progress)) * 100)}%` }}
                        />
                    </span>
                </span>
            )}
        </Link>
    )
}
