/**
 * The pieces a match is drawn from wherever it appears: the score block, the
 * highlight chips, my goals and assists, and the head-to-head rows. One file, so
 * the list, the match page and the profile can't tell a match three ways.
 */

import { Icon } from "@iconify/react"

import { formatMatchDay } from "../../matchDates"
import {
    HIGHLIGHT_ICONS,
    HIGHLIGHT_SHORT_LABELS,
    MATCH_RESULT_LABELS,
    countOf,
    loggedStat,
    resultTone,
} from "../../matchDiaryMeta"
import type { HeadToHeadRow, MatchEntry, MatchHighlight, MatchResult } from "../../types"
import MatchResultBadge from "../MatchResultBadge/MatchResultBadge"
import styles from "./MatchPieces.module.css"

const LETTERS: Record<MatchResult, string> = { win: "W", draw: "D", loss: "L", na: "" }

/** "1–1 (4–3 pens)" → the score alone, and whether a shootout decided it. */
const scoreParts = (display: string): { score: string; pens: boolean } => ({
    score: display.split(" (")[0],
    pens: display.includes("pens"),
})

/**
 * "W 3–1", "W 1–1 · pens". An entry from before scores existed keeps its letter.
 * The letter says it as well as the colour.
 */
export function ScoreBlock({
    scoreDisplay,
    result,
    size = "md",
}: {
    scoreDisplay: string | null
    result: MatchResult
    size?: "sm" | "md"
}) {
    if (!scoreDisplay) return <MatchResultBadge result={result} size={size} />
    const { score, pens } = scoreParts(scoreDisplay)

    return (
        <span
            className={`${styles.score} ${size === "sm" ? styles.scoreSm : ""}`}
            data-tone={resultTone(result)}
            role="img"
            aria-label={`${MATCH_RESULT_LABELS[result]} ${score}${pens ? " on penalties" : ""}`.trim()}
        >
            <span className={styles.scoreNumbers}>{score}</span>
            <span className={styles.scoreLetter}>
                {LETTERS[result]}
                {pens && " · pens"}
            </span>
        </span>
    )
}

/** Best first, as the server sends them. */
export function HighlightChips({
    highlights,
    max,
}: {
    highlights: MatchHighlight[]
    max?: number
}) {
    if (highlights.length === 0) return null
    return (
        <span className={styles.chips}>
            {highlights.slice(0, max).map((key) => (
                <span key={key} className={styles.chip}>
                    <Icon icon={HIGHLIGHT_ICONS[key]} width={13} height={13} aria-hidden="true" />
                    {HIGHLIGHT_SHORT_LABELS[key]}
                </span>
            ))}
        </span>
    )
}

/** My goals and assists as icon and number, only what isn't zero. */
export function MyNumbers({ entry }: { entry: Pick<MatchEntry, "stats"> }) {
    const goals = loggedStat(entry, "goals")
    const assists = loggedStat(entry, "assists")
    if (!goals && !assists) return null
    return (
        <span className={styles.numbers}>
            {goals > 0 && (
                <span
                    className={styles.number}
                    role="img"
                    aria-label={countOf(goals, "goal", "goals")}
                >
                    <Icon icon="mdi:soccer" width={15} height={15} aria-hidden="true" />
                    {goals}
                </span>
            )}
            {assists > 0 && (
                <span
                    className={styles.number}
                    role="img"
                    aria-label={countOf(assists, "assist", "assists")}
                >
                    <Icon icon="mdi:shoe-cleat" width={15} height={15} aria-hidden="true" />
                    {assists}
                </span>
            )}
        </span>
    )
}

/** "Last 3 vs City FC": what happened the last times these two met. */
export function HeadToHead({
    opponent,
    rows,
}: {
    opponent: string
    rows: HeadToHeadRow[]
}) {
    if (rows.length === 0 || !opponent.trim()) return null
    return (
        <section className={styles.h2h}>
            <h3 className={styles.h2hTitle}>
                {rows.length === 1 ? "Last time" : `Last ${rows.length}`} vs {opponent}
            </h3>
            <ul className={styles.h2hRows}>
                {rows.map((row) => (
                    <li key={row.match_id} className={styles.h2hRow}>
                        <ScoreBlock scoreDisplay={row.score_display} result={row.result} size="sm" />
                        <span className={styles.h2hDate}>{formatMatchDay(row.date)}</span>
                    </li>
                ))}
            </ul>
        </section>
    )
}
