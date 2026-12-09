"use client"

/**
 * One badge, opened from a tile on /badges: the medal (lg), the name and the
 * description, the three tiers as a ladder (each tier's medal, its threshold,
 * and "Earned 12 Mar 2026" or "8 sessions to go"), and the value now.
 */

import { ladder, thresholdLine, tierWord } from "../../badgeFormat"
import type { BadgeView } from "../../types"
import BadgeMedal from "../BadgeMedal/BadgeMedal"
import BadgesSheet from "../BadgesSheet/BadgesSheet"
import styles from "./BadgeSheet.module.css"

export default function BadgeSheet({ badge, onClose }: { badge: BadgeView; onClose: () => void }) {
    const steps = ladder(badge)

    return (
        <BadgesSheet title={badge.name} onClose={onClose}>
            {() => (
                <div className={styles.content}>
                    <div className={styles.hero}>
                        <BadgeMedal
                            icon={badge.icon}
                            tier={badge.tier}
                            name={badge.name}
                            progress={badge.progress}
                            size="lg"
                        />
                        <p className={styles.tier} data-earned={badge.tier ? "" : undefined}>
                            {tierWord(badge.tier)}
                        </p>
                        {badge.description && <p className={styles.description}>{badge.description}</p>}
                    </div>

                    <ol className={styles.ladder} aria-label="Tiers">
                        {steps.map((step) => (
                            <li key={step.tier} className={styles.step} data-earned={step.earnedAt ? "" : undefined}>
                                <span aria-hidden="true" className={styles.stepMedal}>
                                    <BadgeMedal
                                        icon={badge.icon}
                                        tier={step.earnedAt ? step.tier : null}
                                        name={`${badge.name} ${tierWord(step.tier)}`}
                                        size="sm"
                                    />
                                </span>
                                <span className={styles.stepText}>
                                    <span className={styles.stepName}>
                                        {tierWord(step.tier)} · {step.target}
                                    </span>
                                    <span className={styles.stepStatus}>{step.status}</span>
                                </span>
                            </li>
                        ))}
                    </ol>

                    <p className={styles.value}>
                        <span className={styles.valueLabel}>Now</span>
                        <strong>{thresholdLine(badge.value, badge.unit, badge.unit_singular)}</strong>
                    </p>
                </div>
            )}
        </BadgesSheet>
    )
}
