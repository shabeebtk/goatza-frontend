"use client"

/**
 * One match in the list, plus the skeleton that stands in for it. They share a
 * file because they have to share a shape.
 *
 * Score first, then who played, then when and what. Everything else the player
 * logged is on the match page.
 *
 * It never prints a stat the player did not log: an absent stat is not a zero,
 * and a made-up "0" would be a number nobody entered.
 */

import { useImageFailed } from "@/shared/hooks/useImageFailed"
import { formatMatchDay, formatMatchDayLong } from "../../matchDates"
import {
    HIGHLIGHT_LABELS,
    MATCH_FORMAT_LABELS,
    MATCH_RESULT_LABELS,
    MATCH_TYPE_LABELS,
    VENUE_TYPE_LABELS,
    VENUE_TYPE_LETTERS,
    countOf,
    loggedStat,
    matchTitle,
} from "../../matchDiaryMeta"
import type { MatchEntry } from "../../types"
import { HighlightChips, MyNumbers, ScoreBlock } from "../MatchPieces/MatchPieces"
import styles from "./MatchDiaryPage.module.css"

/** How many highlight chips fit on a card before it grows a line. */
export const MAX_CARD_CHIPS = 2

/** "Sat 19 Dec · District League · 7-a-side · H". Eleven a side goes without saying. */
export const matchMetaLine = (entry: MatchEntry): string =>
    [
        formatMatchDay(entry.date),
        entry.competition_name || MATCH_TYPE_LABELS[entry.match_type],
        entry.match_format !== "eleven" &&
            entry.match_format !== "other" &&
            MATCH_FORMAT_LABELS[entry.match_format],
        entry.venue_type && VENUE_TYPE_LETTERS[entry.venue_type],
    ]
        .filter(Boolean)
        .join(" · ")

/** The card as a sentence: what is visible is fragments ("H", "3–1"). */
const spokenLabel = (entry: MatchEntry): string => {
    const goals = loggedStat(entry, "goals")
    const assists = loggedStat(entry, "assists")
    return [
        matchTitle(entry),
        [MATCH_RESULT_LABELS[entry.result], entry.score_display].filter(Boolean).join(" "),
        formatMatchDayLong(entry.date),
        entry.competition_name || MATCH_TYPE_LABELS[entry.match_type],
        entry.venue_type && VENUE_TYPE_LABELS[entry.venue_type],
        goals > 0 && countOf(goals, "goal", "goals"),
        assists > 0 && countOf(assists, "assist", "assists"),
        ...entry.highlights.slice(0, MAX_CARD_CHIPS).map((key) => HIGHLIGHT_LABELS[key]),
    ]
        .filter(Boolean)
        .join(", ")
}

export function MatchEntryCard({
    entry,
    onOpen,
}: {
    entry: MatchEntry
    onOpen: (entry: MatchEntry) => void
}) {
    // A thumb that fails to load is simply not drawn: the card lays out exactly
    // as a match with no photo, never with the broken-image box.
    const thumb = useImageFailed(entry.photo_url)
    return (
        <li className={styles.card}>
            <button
                type="button"
                className={styles.cardBtn}
                aria-label={spokenLabel(entry)}
                onClick={() => onOpen(entry)}
            >
                <ScoreBlock scoreDisplay={entry.score_display} result={entry.result} />

                <span className={styles.cardMain}>
                    <span className={styles.cardTitle}>{matchTitle(entry)}</span>
                    <span className={styles.cardMeta}>{matchMetaLine(entry)}</span>
                    <HighlightChips highlights={entry.highlights} max={MAX_CARD_CHIPS} />
                </span>

                <MyNumbers entry={entry} />

                {entry.photo_url && !thumb.failed && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={entry.photo_url}
                        alt=""
                        className={styles.cardThumb}
                        loading="lazy"
                        decoding="async"
                        {...thumb.imgProps}
                    />
                )}
            </button>
        </li>
    )
}

export function MatchEntryCardSkeleton() {
    return (
        <li className={styles.cardSkeleton} aria-hidden="true">
            <span className={styles.skeletonBadge} />
            <span className={styles.skeletonLines}>
                <span className={styles.skeletonLine} data-width="title" />
                <span className={styles.skeletonLine} data-width="meta" />
            </span>
        </li>
    )
}
