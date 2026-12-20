"use client"

/**
 * A Pro piece of the form the player's plan doesn't have: shown, named, and
 * said why, rather than hidden. The plan's own sentence, and the way to it.
 */

import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"

import type { MatchFeature, MatchFeatures } from "../../hooks/useMatchFeatures"
import styles from "./MatchEntrySheet.module.css"

export default function LockedFeatureRow({
    which,
    label,
    features,
}: {
    which: MatchFeature
    label: string
    features: MatchFeatures
}) {
    const { message, canUpgrade } = features.of(which)
    return (
        <div className={styles.lockedRow}>
            <Icon icon="mdi:lock-outline" width={18} height={18} aria-hidden="true" />
            <div className={styles.lockedText}>
                <span className={styles.lockedLabel}>
                    {label} <ProBadge size="sm" className={styles.lockedBadge} />
                </span>
                <span className={styles.fieldHint}>{message}</span>
            </div>
            {canUpgrade && (
                <button
                    type="button"
                    className={styles.linkBtn}
                    onClick={() => features.openUpgrade(which)}
                >
                    Upgrade
                </button>
            )}
        </div>
    )
}
