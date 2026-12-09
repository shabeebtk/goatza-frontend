"use client"

import { Icon } from "@iconify/react"

import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"

import { useExerciseHistory } from "../../hooks/useTraining"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import type { Units } from "../../types"
import { formatRelativeDay, formatSetValues, plural } from "../../utils/format"
import { formatNumber } from "../../utils/units"
import { RetryState } from "../Controls/Controls"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./ExerciseDetail.module.css"

/**
 * Every time this exercise was logged, newest first, paged. Free history is
 * limited: what is older is kept on the server and counted in `hidden_count`,
 * which the footer offers to unlock.
 */
export default function ExerciseHistorySheet({
    exerciseId,
    measure,
    units,
    today,
    onClose,
}: {
    exerciseId: string
    measure: string
    units: Units
    today: string
    onClose: () => void
}) {
    const history = useExerciseHistory(exerciseId)
    const openUpgrade = useTrainingUpgrade()
    const sentinel = useLoadMoreSentinel({
        hasNextPage: Boolean(history.hasNextPage),
        isFetchingNextPage: history.isFetchingNextPage,
        isError: history.isFetchNextPageError,
        fetchNextPage: () => void history.fetchNextPage({ cancelRefetch: false }),
    })

    const rows = history.data?.pages.flatMap((page) => page.results) ?? []
    const hidden = history.data?.pages[0]?.history_limit.hidden_count ?? 0

    return (
        <TrainingSheet title="History" onClose={onClose} size="full">
            {(close) => (
                <div className={styles.historyBody}>
                    {history.isPending ? (
                        <div className={styles.historyList} aria-busy="true">
                            {[0, 1, 2].map((i) => (
                                <div key={i} className={styles.skeleton} data-size="row" />
                            ))}
                        </div>
                    ) : history.isError && !history.data ? (
                        <RetryState message="Couldn't load your history." onRetry={() => void history.refetch()} />
                    ) : rows.length === 0 ? (
                        <p className={styles.muted}>You haven&apos;t logged this exercise yet.</p>
                    ) : (
                        <ol className={styles.historyList}>
                            {rows.map((row) => (
                                <li key={`${row.session_id}-${row.local_date}`} className={styles.historyRow}>
                                    <div className={styles.historyHead}>
                                        <span className={styles.historyDay}>
                                            {formatRelativeDay(row.local_date, today)}
                                        </span>
                                        {row.name && <span className={styles.muted}>{row.name}</span>}
                                    </div>
                                    <ul className={styles.setList}>
                                        {row.sets.map((set) => (
                                            <li key={`${set.order}-${set.side}`} className={styles.setChip}>
                                                {formatSetValues(measure, set, units)}
                                                {set.side ? ` · ${set.side === "left" ? "L" : "R"}` : ""}
                                            </li>
                                        ))}
                                    </ul>
                                </li>
                            ))}
                        </ol>
                    )}

                    {history.hasNextPage && <div ref={sentinel} className={styles.sentinel} aria-hidden="true" />}
                    {history.isFetchNextPageError && (
                        <RetryState message="Couldn't load more." onRetry={() => void history.fetchNextPage()} />
                    )}

                    {!history.hasNextPage && hidden > 0 && (
                        <div className={styles.hiddenFooter}>
                            <Icon icon="mdi:lock-outline" width={18} height={18} aria-hidden="true" />
                            <p>
                                {formatNumber(hidden)} older {plural(hidden, "session")}{" "}
                                {hidden === 1 ? "is" : "are"} kept safe. See your full history with Pro.
                            </p>
                            <button
                                type="button"
                                className={styles.linkBtn}
                                onClick={() => {
                                    close()
                                    openUpgrade("history")
                                }}
                            >
                                See plans
                            </button>
                        </div>
                    )}
                </div>
            )}
        </TrainingSheet>
    )
}
