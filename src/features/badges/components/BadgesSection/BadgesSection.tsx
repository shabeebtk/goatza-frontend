"use client"

/**
 * Badges on a player's profile, right after Training.
 *
 * ── Who sees what ─────────────────────────────────────────────
 *
 * VISITOR → the badges the player has earned, best tier first: a row of up
 *           to six medals (names under them from 768px) and "See all" when
 *           there are more, which opens a sheet listing every one with its
 *           tier and date. Nothing earned: NOTHING. The server's one 404
 *           (hidden, not a player, a block) also renders NOTHING, so a hidden
 *           section can't be told apart from an empty one.
 * OWNER   → nothing earned: an invitation to /training. Hidden: the same
 *           card, muted, "Only you can see this." with "Show on my profile"
 *           (an optimistic PATCH of show_on_profile). Shown: the card. Either
 *           way "See all" opens /badges.
 * PUBLIC  → the logged-out profile renders nothing: the endpoint is
 *           authenticated, like training's summary.
 */

import { useState } from "react"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import Link from "next/link"
import { Icon } from "@iconify/react"

import { usePublicProfile } from "@/features/profile/context/PublicProfileContext"

import { formatEarnedDate, tierWord } from "../../badgeFormat"
import { useUpdateBadgeSettings, useUserBadges } from "../../hooks/useBadges"
import type { EarnedBadge } from "../../types"
import BadgeMedal from "../BadgeMedal/BadgeMedal"
import BadgesSheet from "../BadgesSheet/BadgesSheet"
import styles from "./BadgesSection.module.css"

/** How many medals the card shows before "See all". */
export const SECTION_LIMIT = 6

export default function BadgesSection({ username, isOwn }: { username: string; isOwn: boolean }) {
    const publicProfile = usePublicProfile()
    const query = useUserBadges(username, { enabled: !publicProfile })
    const update = useUpdateBadgeSettings()
    const [listOpen, setListOpen] = useState(false)

    if (publicProfile) return null
    const data = query.data
    if (!data) return null

    const owner = isOwn && data.is_owner

    if (owner && data.earned === 0) {
        return (
            <div className={styles.section}>
                <Link href="/training" className={styles.invitation}>
                    <Icon icon="mdi:medal-outline" width={18} height={18} aria-hidden="true" />
                    <span>Earn badges as you train.</span>
                    <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
                </Link>
            </div>
        )
    }
    if (!owner && data.earned === 0) return null

    const hidden = owner && !data.shown
    const shownBadges = data.badges.slice(0, SECTION_LIMIT)
    const more = data.badges.length > SECTION_LIMIT

    return (
        <div className={styles.section} id="badges">
            <div className={styles.header}>
                <h2 className={styles.title}>
                    <Icon icon="mdi:medal" width={18} height={18} aria-hidden="true" />
                    Badges · {data.earned}
                </h2>
                {owner ? (
                    <Link href="/badges" className={styles.action}>
                        See all
                    </Link>
                ) : (
                    more && (
                        <button
                            type="button"
                            className={styles.action}
                            aria-haspopup="dialog"
                            onClick={() => setListOpen(true)}
                        >
                            See all
                        </button>
                    )
                )}
            </div>

            <div className={styles.card} data-muted={hidden ? "" : undefined}>
                <ul className={styles.row} aria-label="Badges earned">
                    {shownBadges.map((badge) => (
                        <li key={badge.key} className={styles.item}>
                            <BadgeMedal icon={badge.icon} tier={badge.tier} name={badge.name} size="sm" />
                            <span className={styles.itemName} aria-hidden="true">
                                {badge.name}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>

            {hidden && (
                <div className={styles.ownerRow}>
                    <span className={styles.ownerNote}>
                        <Icon icon="mdi:eye-off-outline" width={16} height={16} aria-hidden="true" />
                        Only you can see this.
                    </span>
                    <button
                        type="button"
                        className={styles.showBtn}
                        disabled={update.isPending}
                        onClick={() => update.mutate({ show_on_profile: true })}
                    >
                        Show on my profile
                    </button>
                </div>
            )}

            <OverlayPresence>
                {listOpen && (
                    <BadgesSheet title={`Badges · ${data.earned}`} onClose={() => setListOpen(false)}>
                        {() => <EarnedList badges={data.badges} />}
                    </BadgesSheet>
                )}
            </OverlayPresence>
        </div>
    )
}

function EarnedList({ badges }: { badges: EarnedBadge[] }) {
    return (
        <ul className={styles.list}>
            {badges.map((badge) => {
                const date = formatEarnedDate(badge.earned_at)
                return (
                    <li key={badge.key} className={styles.listItem}>
                        <span aria-hidden="true" className={styles.listMedal}>
                            <BadgeMedal icon={badge.icon} tier={badge.tier} name={badge.name} size="sm" />
                        </span>
                        <span className={styles.listText}>
                            <span className={styles.listName}>{badge.name}</span>
                            <span className={styles.listMeta}>
                                {tierWord(badge.tier)}
                                {date ? ` · ${date}` : ""}
                            </span>
                        </span>
                    </li>
                )
            })}
        </ul>
    )
}
