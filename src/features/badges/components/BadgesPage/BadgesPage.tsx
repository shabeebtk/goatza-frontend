"use client"

/**
 * /badges: every badge the player can earn, by area, with what they have.
 *
 * - The summary: "{earned} of {total} earned", the three tier counts, and the
 *   "Show on my profile" switch (optimistic, useUpdateBadgeSettings).
 * - Per area, a grid of tiles (2 columns on a phone, 4 from 768px): the medal
 *   with its tier, or the progress arc; the name; the tier word or "Not
 *   earned yet"; "42 / 50 sessions" to the next tier, or "All tiers earned".
 *   A tap opens BadgeSheet.
 * - The "challenges" area (each challenge's badge) renders like the others,
 *   with "See challenges" under its heading.
 *
 * NEW. Badges the server has not seen celebrated carry `new`. The page keeps
 * the keys it found on its first answer for the whole visit (the "New" tag
 * and the celebration), marks them seen once, and the next visit shows them
 * as ordinary tiles. The refetch that follows the mark doesn't take the tag
 * away mid-visit, because the tag reads the kept keys, not the cache.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import { BackHeader } from "@/shared/components/ui"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { progressLine, tierCounts, TIERS_HIGH_FIRST, tierWord } from "../../badgeFormat"
import { useMarkBadgesSeen, useMyBadges, useUpdateBadgeSettings } from "../../hooks/useBadges"
import { tierLabel, type BadgeView, type MyBadges } from "../../types"
import BadgeMedal from "../BadgeMedal/BadgeMedal"
import BadgeSheet from "../BadgeSheet/BadgeSheet"
import styles from "./BadgesPage.module.css"

const TIER_ICON = "mdi:medal"

/** The area challenge badges sit in (the server's `AREAS`). */
export const CHALLENGES_AREA = "challenges"

/** The areas in the server's order, then any area a badge names that the list left out. */
export const groupByArea = (data: Pick<MyBadges, "areas" | "badges">) => {
    const groups = data.areas.map((area) => ({
        key: area.key,
        label: area.label,
        badges: data.badges.filter((badge) => badge.area === area.key),
    }))
    const known = new Set(data.areas.map((area) => area.key))
    for (const badge of data.badges) {
        if (known.has(badge.area)) continue
        known.add(badge.area)
        groups.push({
            key: badge.area,
            label: badge.area.charAt(0).toUpperCase() + badge.area.slice(1),
            badges: data.badges.filter((other) => other.area === badge.area),
        })
    }
    return groups.filter((group) => group.badges.length > 0)
}

export default function BadgesPage() {
    const query = useMyBadges()
    const switchId = useId()
    const update = useUpdateBadgeSettings()
    const { mutate: markSeen } = useMarkBadgesSeen()
    const data = query.data

    // The keys that were new on the first answer, kept for the visit.
    const [newKeys, setNewKeys] = useState<ReadonlySet<string> | null>(null)
    if (data && newKeys === null) {
        setNewKeys(new Set(data.badges.filter((badge) => badge.new).map((badge) => badge.key)))
    }

    const marked = useRef(false)
    useEffect(() => {
        if (!newKeys || newKeys.size === 0 || marked.current) return
        marked.current = true
        markSeen([...newKeys])
    }, [newKeys, markSeen])

    const [openKey, setOpenKey] = useState<string | null>(null)
    const groups = useMemo(() => (data ? groupByArea(data) : []), [data])
    const counts = useMemo(() => tierCounts(data?.badges ?? []), [data])

    if (query.isError && !data) {
        return (
            <div className={styles.page}>
                <BackHeader title="Badges" fallback="/training" />
                <div className={styles.retry} role="status">
                    <Icon icon="mdi:cloud-off-outline" width={28} height={28} aria-hidden="true" />
                    <p>Couldn&apos;t load your badges.</p>
                    <button type="button" className={styles.retryBtn} onClick={() => void query.refetch()}>
                        Try again
                    </button>
                </div>
            </div>
        )
    }

    if (!data) {
        return (
            <div className={styles.page} aria-busy="true">
                <BackHeader title="Badges" fallback="/training" />
                <span className={styles.skeleton} data-summary="" aria-hidden="true" />
                <div className={styles.grid} aria-hidden="true">
                    {Array.from({ length: 8 }, (_, index) => (
                        <span key={index} className={styles.skeleton} data-testid="badge-skeleton" />
                    ))}
                </div>
            </div>
        )
    }

    const openBadge = openKey ? data.badges.find((badge) => badge.key === openKey) ?? null : null
    const shown = data.show_on_profile

    return (
        <div className={styles.page}>
            <BackHeader title="Badges" fallback="/training" />

            <section className={styles.summary} aria-label="Your badges">
                <p className={styles.count}>
                    <strong>{data.earned}</strong> of {data.total} earned
                </p>
                <ul className={styles.tiers}>
                    {TIERS_HIGH_FIRST.map((tier) => (
                        <li key={tier} className={styles.tierCount}>
                            <span aria-hidden="true" className={styles.tierMedal}>
                                <BadgeMedal icon={TIER_ICON} tier={tier} name={tierLabel(tier)} size="sm" />
                            </span>
                            <span>
                                {counts[tier]} {tierLabel(tier)}
                            </span>
                        </li>
                    ))}
                </ul>
                {data.earned === 0 && <p className={styles.first}>Your first badge is one session away.</p>}

                <div className={styles.switchRow}>
                    <span className={styles.switchText}>
                        <span id={`${switchId}-label`} className={styles.switchLabel}>
                            Show on my profile
                        </span>
                        <span id={`${switchId}-hint`} className={styles.switchHint}>
                            {shown ? "Anyone signed in can see the badges you've earned." : "Only you can see your badges."}
                        </span>
                    </span>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={shown}
                        aria-labelledby={`${switchId}-label`}
                        aria-describedby={`${switchId}-hint`}
                        className={styles.switch}
                        data-on={shown ? "" : undefined}
                        data-busy={update.isPending ? "" : undefined}
                        onClick={() => update.mutate({ show_on_profile: !shown })}
                    >
                        <span className={styles.knob} aria-hidden="true" />
                    </button>
                </div>
            </section>

            {groups.map((group) => (
                <section key={group.key} className={styles.area} aria-labelledby={`badges-area-${group.key}`}>
                    <h2 id={`badges-area-${group.key}`} className={styles.areaTitle}>
                        {group.label}
                    </h2>
                    {group.key === CHALLENGES_AREA && (
                        <Link href="/challenges" className={styles.areaLink}>
                            See challenges
                            <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
                        </Link>
                    )}
                    <ul className={styles.grid}>
                        {group.badges.map((badge) => (
                            <li key={badge.key}>
                                <BadgeTile
                                    badge={badge}
                                    isNew={newKeys?.has(badge.key) ?? badge.new}
                                    onOpen={() => setOpenKey(badge.key)}
                                />
                            </li>
                        ))}
                    </ul>
                </section>
            ))}

            <OverlayPresence>
                {openBadge && <BadgeSheet badge={openBadge} onClose={() => setOpenKey(null)} />}
            </OverlayPresence>
        </div>
    )
}

function BadgeTile({ badge, isNew, onOpen }: { badge: BadgeView; isNew: boolean; onOpen: () => void }) {
    return (
        <button
            type="button"
            className={styles.tile}
            data-earned={badge.tier ? "" : undefined}
            onClick={onOpen}
            aria-haspopup="dialog"
        >
            {isNew && <span className={styles.newTag}>New</span>}
            {/* The button's own words say it all; the medal would repeat them. */}
            <span className={styles.tileMedal} aria-hidden="true">
                <BadgeMedal
                    icon={badge.icon}
                    tier={badge.tier}
                    name={badge.name}
                    progress={badge.progress}
                    size="md"
                    celebrate={isNew}
                />
            </span>
            <span className={styles.tileName}>{badge.name}</span>
            <span className={styles.tileTier}>{tierWord(badge.tier)}</span>
            <span className={styles.tileProgress}>{progressLine(badge)}</span>
        </button>
    )
}
