"use client"

/**
 * Training on a player's profile, right after the match diary.
 *
 * ── Who sees what ─────────────────────────────────────────────
 *
 * VISITOR → the summary the player chose to show: sessions a week (last four
 *           weeks), the weekly streak when it is 2+, and the total since they
 *           started. Never a session, a note or a number from inside one. The
 *           server's one 404 (hidden, not a player, a block) renders NOTHING,
 *           so a hidden summary can't be told apart from none.
 * OWNER   → no sessions yet: an invitation to /training. Hidden: the same card,
 *           muted, "Only you can see this." with "Show on my profile" (an
 *           optimistic PATCH of show_on_profile). Shown: "Visible on your
 *           profile" and a link to the training settings.
 * PUBLIC  → the logged-out profile renders nothing: the summary endpoint is
 *           authenticated, like the diary's.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import { usePublicProfile } from "@/features/profile/context/PublicProfileContext"

import { trainingKeys, useTrainingSummary, useUpdateTrainingSettings } from "../../hooks/useTraining"
import type { TrainingSummary } from "../../types"
import { formatMonthShort, plural } from "../../utils/format"
import { formatNumber } from "../../utils/units"
import styles from "./TrainingSection.module.css"

/** The lines the card shows, in order. Exported for the tests. */
export const summaryLines = (summary: TrainingSummary): string[] => {
    const lines = [`${formatNumber(summary.per_week, 1)} ${summary.per_week === 1 ? "session" : "sessions"} a week`]
    if (summary.current_streak_weeks >= 2) lines.push(`${summary.current_streak_weeks}-week streak`)
    lines.push(
        summary.since
            ? `${formatNumber(summary.total_sessions)} ${plural(summary.total_sessions, "session")} since ${formatMonthShort(summary.since)}`
            : `${formatNumber(summary.total_sessions)} ${plural(summary.total_sessions, "session")}`
    )
    return lines
}

export default function TrainingSection({
    username,
    isOwn,
    visible,
}: {
    username: string
    isOwn: boolean
    /**
     * The profile payload's `training_summary_visible`. False skips the
     * request (it would only 404); undefined — an older backend, or the own
     * profile's payload — asks as before, and a 404 is null, never retried.
     */
    visible?: boolean
}) {
    const publicProfile = usePublicProfile()
    const qc = useQueryClient()
    const summaryQuery = useTrainingSummary(username, { enabled: !publicProfile && visible !== false })
    const updateSettings = useUpdateTrainingSettings()

    if (publicProfile) return null
    const summary = summaryQuery.data
    if (!summary) return null

    const owner = isOwn && summary.is_owner

    if (owner && summary.total_sessions === 0) {
        return (
            <div className={styles.section}>
                <Link href="/training" className={styles.invitation}>
                    <Icon icon="mdi:arm-flex-outline" width={18} height={18} aria-hidden="true" />
                    <span>Train with drills, routines and a weekly streak.</span>
                    <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
                </Link>
            </div>
        )
    }
    if (!owner && summary.total_sessions === 0) return null

    const hidden = owner && !summary.shown

    const show = () => {
        const key = trainingKeys.summary(username)
        const previous = qc.getQueryData<TrainingSummary | null>(key)
        if (previous) qc.setQueryData<TrainingSummary>(key, { ...previous, shown: true })
        updateSettings.mutate(
            { show_on_profile: true },
            {
                onError: () => qc.setQueryData(key, previous),
                onSettled: () => void qc.invalidateQueries({ queryKey: key }),
            }
        )
    }

    return (
        <div className={styles.section} id="training">
            <div className={styles.header}>
                <h2 className={styles.title}>
                    <Icon icon="mdi:arm-flex" width={18} height={18} aria-hidden="true" />
                    Training
                </h2>
                {owner && (
                    <Link href="/training" className={styles.openLink}>
                        Open
                    </Link>
                )}
            </div>

            <div className={styles.card} data-muted={hidden ? "" : undefined}>
                <ul className={styles.lines}>
                    {summaryLines(summary).map((line, index) => (
                        <li key={line} className={index === 0 ? styles.lead : undefined}>
                            {index === 1 && summary.current_streak_weeks >= 2 && (
                                <Icon icon="mdi:fire" width={16} height={16} aria-hidden="true" className={styles.flame} />
                            )}
                            {line}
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
                        disabled={updateSettings.isPending}
                        onClick={show}
                    >
                        Show on my profile
                    </button>
                </div>
            )}
            {owner && !hidden && (
                <div className={styles.ownerRow}>
                    <span className={styles.ownerNote}>
                        <Icon icon="mdi:eye-outline" width={16} height={16} aria-hidden="true" />
                        Visible on your profile
                    </span>
                    <Link href="/settings/training" className={styles.settingsLink}>
                        Training settings
                    </Link>
                </div>
            )}
        </div>
    )
}
