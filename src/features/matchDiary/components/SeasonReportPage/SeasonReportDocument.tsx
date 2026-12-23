"use client"

/** The report itself: what is on screen is what is on paper. */

import dayjs from "dayjs"

import { useImageFailed } from "@/shared/hooks/useImageFailed"

import { formatMatchDate } from "../../matchDates"
import {
    HIGHLIGHT_SHORT_LABELS,
    countOf,
    formatStatValue,
    matchTitle,
    statNameFor,
} from "../../matchDiaryMeta"
import type { MatchResult, MatchRow, SeasonReport } from "../../types"
import { formatRate } from "../AdvancedStatsCard/formatRate"
import { scoreTotal } from "../AdvancedStatsCard/scoreTotal"
import styles from "./SeasonReportPage.module.css"

const RESULT_LETTERS: Record<MatchResult, string> = { win: "W", draw: "D", loss: "L", na: "" }

/** "W 3–1", "D 1–1 (4–3 pens)", or the letter alone for an old entry with no score. */
const scoreLine = (row: MatchRow): string =>
    [RESULT_LETTERS[row.result], row.score_display].filter(Boolean).join(" ") || "—"

const rowTitle = (row: MatchRow): string =>
    matchTitle({ team_display: row.team, opponent_name: row.opponent_name })

/** The columns a phone has no room for, on one line: "W 3–1 · 90' · 2 G · 0 A · 4★". */
const phoneLine = (row: MatchRow, hasGoals: boolean): string =>
    [
        [RESULT_LETTERS[row.result], row.score_display].filter(Boolean).join(" "),
        row.minutes_played !== null && `${row.minutes_played}'`,
        hasGoals && `${row.goals} G`,
        hasGoals && `${row.assists} A`,
        row.self_rating !== null && `${row.self_rating}★`,
    ]
        .filter(Boolean)
        .join(" · ")

const highlightsLine = (row: MatchRow): string =>
    row.highlights.map((key) => HIGHLIGHT_SHORT_LABELS[key]).join(", ")

/**
 * The player photo in the report head, or nothing: a photo that fails to load
 * is left out as a missing one is, never a broken-image box on paper.
 */
function ReportPhoto({ src }: { src?: string | null }) {
    const { failed, imgProps } = useImageFailed(src)
    if (!src || failed) return null
    // eslint-disable-next-line @next/next/no-img-element -- printed: next/image lazy-loads
    return <img className={styles.photo} src={src} alt="" {...imgProps} />
}

export default function SeasonReportDocument({ report }: { report: SeasonReport }) {
    const { player, totals, highlights } = report
    // A cricketer's season has no goals in it: the columns would be all zeros.
    const hasGoals =
        totals.goals + totals.assists + totals.goals_for + totals.goals_against > 0
    const teamGoals = scoreTotal(totals)

    const figures: { label: string; value: string }[] = [
        { label: totals.matches === 1 ? "Match" : "Matches", value: String(totals.matches) },
        ...(hasGoals
            ? [
                { label: totals.goals === 1 ? "Goal" : "Goals", value: String(totals.goals) },
                {
                    label: totals.assists === 1 ? "Assist" : "Assists",
                    value: String(totals.assists),
                },
            ]
            : []),
        ...(totals.minutes > 0
            ? [{ label: "Minutes", value: totals.minutes.toLocaleString("en-IN") }]
            : []),
        ...(totals.average_rating !== null
            ? [{ label: "Avg rating", value: totals.average_rating.toFixed(1) }]
            : []),
    ]

    const chips = [
        highlights.hat_tricks > 0 && countOf(highlights.hat_tricks, "hat-trick", "hat-tricks"),
        highlights.clean_sheets > 0 &&
        countOf(highlights.clean_sheets, "clean sheet", "clean sheets"),
        highlights.player_of_match > 0 && `${highlights.player_of_match}× player of the match`,
        highlights.captain > 0 && `${highlights.captain}× captain`,
        highlights.penalty_wins > 0 &&
        countOf(highlights.penalty_wins, "win on penalties", "wins on penalties"),
    ].filter((line): line is string => Boolean(line))

    return (
        <article className={styles.report} data-print-root="" aria-labelledby="report-title">
            <section className={styles.section}>
                <header className={styles.head}>
                    <ReportPhoto src={player.photo_url} />
                    <div className={styles.who}>
                        <h1 id="report-title" className={styles.name}>
                            {player.name}
                        </h1>
                        <p className={styles.sub}>
                            {[`Season ${report.season}`, player.position, report.teams.join(", ")]
                                .filter(Boolean)
                                .join(" · ")}
                        </p>
                    </div>
                </header>

                <dl className={styles.figures}>
                    {figures.map((figure) => (
                        <div key={figure.label}>
                            <dt>{figure.label}</dt>
                            <dd>{figure.value}</dd>
                        </div>
                    ))}
                </dl>

                <p className={styles.record}>
                    <strong>{totals.wins}</strong> won · <strong>{totals.draws}</strong> drawn ·{" "}
                    <strong>{totals.losses}</strong> lost
                    {teamGoals && (
                        <>
                            {" · team goals "}
                            {/* "4–2 in 2 of 17" is one figure: never a lone "17". */}
                            <span className={styles.keep}>{teamGoals}</span>
                        </>
                    )}
                </p>

                {chips.length > 0 && (
                    <>
                        <h2 className={styles.heading}>Highlights</h2>
                        <ul className={styles.chips}>
                            {chips.map((line) => (
                                <li key={line}>{line}</li>
                            ))}
                        </ul>
                    </>
                )}

                {report.best_matches.length > 0 && (
                    <>
                        <h2 className={styles.heading}>Best matches</h2>
                        <ul className={styles.best}>
                            {report.best_matches.map((row) => (
                                <li key={row.match_id}>
                                    <span className={styles.bestScore}>{scoreLine(row)}</span>
                                    <span className={styles.bestText}>
                                        <span className={styles.bestTitle}>{rowTitle(row)}</span>
                                        <span className={styles.sub}>
                                            {[
                                                formatMatchDate(row.date),
                                                row.goals > 0 &&
                                                countOf(row.goals, "goal", "goals"),
                                                row.assists > 0 &&
                                                countOf(row.assists, "assist", "assists"),
                                                highlightsLine(row),
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </section>

            <section className={styles.section}>
                {report.stats.length > 0 && (
                    <>
                        <h2 className={styles.heading}>Stats</h2>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th scope="col">Stat</th>
                                    <th scope="col">Total</th>
                                    <th scope="col">Per 90</th>
                                </tr>
                            </thead>
                            <tbody>
                                {report.stats.map((stat) => (
                                    <tr key={stat.field_id}>
                                        <th scope="row">{statNameFor(stat, stat.total)}</th>
                                        <td>
                                            {formatStatValue(stat.total, stat.value_type)}
                                            {stat.unit}
                                        </td>
                                        <td>{formatRate(stat.per_90)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </>
                )}

                <h2 className={styles.heading}>Month by month</h2>
                <div className={styles.scroller}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th scope="col">Month</th>
                                <th scope="col">Matches</th>
                                <th scope="col">
                                    <abbr title="Won, drawn, lost">W–D–L</abbr>
                                </th>
                                {hasGoals && <th scope="col">Goals</th>}
                                {hasGoals && <th scope="col">Assists</th>}
                                <th scope="col">Rating</th>
                            </tr>
                        </thead>
                        <tbody>
                            {report.by_month.map((month) => (
                                <tr key={month.month}>
                                    <th scope="row">{dayjs(`${month.month}-01`).format("MMMM")}</th>
                                    <td>{month.matches}</td>
                                    <td className={styles.keep}>
                                        {month.wins}–{month.draws}–{month.losses}
                                    </td>
                                    {hasGoals && <td>{month.goals}</td>}
                                    {hasGoals && <td>{month.assists}</td>}
                                    <td>{month.average_rating?.toFixed(1) ?? "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            <section className={styles.section}>
                <h2 className={styles.heading}>
                    {totals.matches === 1 ? "The match" : `All ${totals.matches} matches`}
                </h2>
                <div className={styles.scroller}>
                    {/* On a phone the wide columns go and the line under the
                        name says the same. `display: none` both ways, so a
                        screen reader hears whichever one is on screen, once. */}
                    <table className={`${styles.table} ${styles.matches}`}>
                        <thead>
                            <tr>
                                <th scope="col">Date</th>
                                <th scope="col">Match</th>
                                <th scope="col" className={styles.wide}>Score</th>
                                <th scope="col" className={styles.wide}>Mins</th>
                                {hasGoals && <th scope="col" className={styles.wide}>Goals</th>}
                                {hasGoals && <th scope="col" className={styles.wide}>Assists</th>}
                                <th scope="col" className={styles.wide}>Rating</th>
                            </tr>
                        </thead>
                        <tbody>
                            {report.matches.map((row) => (
                                <tr key={row.match_id}>
                                    <td className={styles.date}>
                                        <span className={styles.wide}>
                                            {formatMatchDate(row.date)}
                                        </span>
                                        {/* The season is in the header, whatever year it is. */}
                                        <span className={styles.phone}>
                                            {dayjs(row.date).format("D MMM")}
                                        </span>
                                    </td>
                                    <th scope="row">
                                        {rowTitle(row)}
                                        <span className={`${styles.rowSub} ${styles.phone}`}>
                                            {phoneLine(row, hasGoals)}
                                        </span>
                                        <span className={styles.rowSub}>
                                            {[
                                                row.competition_name || row.match_type_label,
                                                highlightsLine(row),
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </span>
                                    </th>
                                    <td className={`${styles.date} ${styles.wide}`}>
                                        {scoreLine(row)}
                                    </td>
                                    <td className={styles.wide}>{row.minutes_played ?? "—"}</td>
                                    {hasGoals && <td className={styles.wide}>{row.goals}</td>}
                                    {hasGoals && <td className={styles.wide}>{row.assists}</td>}
                                    <td className={styles.wide}>{row.self_rating ?? "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className={styles.foot}>
                    Logged by {player.name}
                    {player.username && ` (@${player.username})`} on Goatza
                </p>
            </section>
        </article>
    )
}
