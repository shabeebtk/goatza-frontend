"use client"

/**
 * The card's later sections: home and away, formats, opponents, this season
 * against last, and how the goals went in. Each is absent when it has nothing to
 * say. Every number is the server's; the deltas are the difference of two.
 */

import { useId, useState } from "react"
import { Icon } from "@iconify/react"

import { formatMatchDay } from "../../matchDates"
import { countOf } from "../../matchDiaryMeta"
import type {
    MatchInsightOpponent,
    MatchInsightsUnlocked,
    MatchInsightSplit,
    MatchSeasonSide,
} from "../../types"
import { formatRate } from "./formatRate"
import { scoreTotal } from "./scoreTotal"
import styles from "./AdvancedStatsCard.module.css"

/** Opponents shown before "Show all", and how many make a search box worth it. */
const OPPONENTS_SHOWN = 5
const SEARCH_FROM = 8

/** "2W 1D 0L · 7–3": the results, then goals for and against when there are any scores. */
const record = (row: Omit<MatchInsightSplit, "label">): string =>
    [`${row.wins}W ${row.draws}D ${row.losses}L`, scoreTotal(row)].filter(Boolean).join(" · ")

function Splits({ title, rows }: { title: string; rows: MatchInsightSplit[] }) {
    return (
        <section className={styles.block} aria-label={title}>
            <h3 className={styles.blockTitle}>{title}</h3>
            <ul className={styles.types}>
                {rows.map((row) => (
                    <li key={row.label} className={styles.type}>
                        <span className={styles.typeLabel}>
                            {row.label}
                            <span className={styles.muted}>
                                {" "}
                                · {countOf(row.matches, "match", "matches")}
                            </span>
                        </span>
                        <span className={styles.typeCounts}>{record(row)}</span>
                    </li>
                ))}
            </ul>
        </section>
    )
}

export function HomeAway({ data }: { data: MatchInsightsUnlocked }) {
    const rows = data.by_venue_type.filter((row) => row.venue_type && row.matches > 0)
    return rows.length > 0 ? <Splits title="Home vs Away" rows={rows} /> : null
}

/** One format is every match again, so it takes two to be worth showing. */
export function ByFormat({ data }: { data: MatchInsightsUnlocked }) {
    const rows = data.by_format.filter((row) => row.matches > 0)
    return rows.length > 1 ? <Splits title="By format" rows={rows} /> : null
}

function OpponentRow({ row }: { row: MatchInsightOpponent }) {
    const [open, setOpen] = useState(false)
    const id = useId()
    const score = scoreTotal(row)
    return (
        <li className={styles.opponent}>
            <button
                type="button"
                className={styles.opponentBtn}
                aria-expanded={open}
                aria-controls={id}
                onClick={() => setOpen((shown) => !shown)}
            >
                <span className={styles.opponentName}>{row.opponent_name}</span>
                <span className={styles.typeCounts}>
                    {row.wins}W {row.draws}D {row.losses}L
                </span>
                <Icon
                    icon={open ? "mdi:chevron-up" : "mdi:chevron-down"}
                    width={18}
                    height={18}
                    aria-hidden="true"
                />
            </button>
            {open && (
                <dl id={id} className={styles.opponentMore}>
                    <div>
                        <dt>Matches</dt>
                        <dd>{row.matches}</dd>
                    </div>
                    {score && (
                        <div>
                            <dt>Score overall</dt>
                            <dd>{score}</dd>
                        </div>
                    )}
                    <div>
                        <dt>My goals</dt>
                        <dd>{row.my_goals}</dd>
                    </div>
                    <div>
                        <dt>My assists</dt>
                        <dd>{row.my_assists}</dd>
                    </div>
                    <div>
                        <dt>Last played</dt>
                        <dd>{formatMatchDay(row.last_played)}</dd>
                    </div>
                </dl>
            )}
        </li>
    )
}

export function HeadToHeadList({ data }: { data: MatchInsightsUnlocked }) {
    const [query, setQuery] = useState("")
    const [showAll, setShowAll] = useState(false)
    const all = data.head_to_head
    if (all.length === 0) return null

    const needle = query.trim().toLowerCase()
    const matching = needle
        ? all.filter((row) => row.opponent_name.toLowerCase().includes(needle))
        : all
    // A search shows everything it found; only the plain list is cut short.
    const rows = needle || showAll ? matching : matching.slice(0, OPPONENTS_SHOWN)

    return (
        <section className={styles.block} aria-label="Head-to-head">
            <h3 className={styles.blockTitle}>Head-to-head</h3>
            {all.length >= SEARCH_FROM && (
                <input
                    type="search"
                    className={styles.search}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Find an opponent"
                    aria-label="Find an opponent"
                    autoComplete="off"
                />
            )}
            {rows.length === 0 ? (
                <p className={styles.footnote}>No opponent called “{query.trim()}”.</p>
            ) : (
                <ul className={styles.opponents}>
                    {rows.map((row) => (
                        <OpponentRow key={row.opponent_name} row={row} />
                    ))}
                </ul>
            )}
            {!needle && all.length > OPPONENTS_SHOWN && (
                <button
                    type="button"
                    className={styles.moreBtn}
                    aria-expanded={showAll}
                    onClick={() => setShowAll((shown) => !shown)}
                >
                    {showAll ? "Show fewer" : `Show all ${all.length}`}
                </button>
            )}
        </section>
    )
}

const COMPARED: {
    label: string
    read: (side: MatchSeasonSide) => number | null
    /** A rate always has its two decimals; a count never has any. */
    rate?: boolean
    unit?: string
}[] = [
        { label: "Matches", read: (side) => side.matches },
        { label: "Win rate", read: (side) => side.win_pct, unit: "%" },
        { label: "Goals", read: (side) => side.goals },
        { label: "Assists", read: (side) => side.assists },
        { label: "Goals per 90", read: (side) => side.goals_per_90, rate: true },
        { label: "Assists per 90", read: (side) => side.assists_per_90, rate: true },
        { label: "Avg rating", read: (side) => side.average_rating, rate: true },
    ]

export function SeasonCompare({
    data,
    renderDelta,
}: {
    data: MatchInsightsUnlocked
    renderDelta: (value: number, season: number, text: string) => React.ReactNode
}) {
    const compare = data.season_compare
    if (!compare?.this || !compare.last) return null
    const { this: now, last } = compare

    const print = (value: number | null, row: (typeof COMPARED)[number]) =>
        value === null
            ? "—"
            : `${row.rate ? formatRate(value) : Math.round(value)}${row.unit ?? ""}`

    return (
        <section className={styles.block} aria-label="This season vs last">
            <h3 className={styles.blockTitle}>This season vs last</h3>
            <table className={styles.table}>
                <thead>
                    <tr>
                        <th scope="col">
                            <span className={styles.srOnly}>Stat</span>
                        </th>
                        <th scope="col">{compare.season}</th>
                        <th scope="col">{compare.previous_season}</th>
                        <th scope="col">Change</th>
                    </tr>
                </thead>
                <tbody>
                    {COMPARED.map((row) => {
                        const a = row.read(now)
                        const b = row.read(last)
                        if (a === null && b === null) return null
                        const change = a === null || b === null ? null : a - b
                        return (
                            <tr key={row.label}>
                                <th scope="row" className={styles.statName}>
                                    {row.label}
                                </th>
                                <td>{print(a, row)}</td>
                                <td>{print(b, row)}</td>
                                <td>
                                    {change === null
                                        ? "—"
                                        : renderDelta(
                                            change,
                                            compare.previous_season,
                                            print(Math.abs(change), row)
                                        )}
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </section>
    )
}

export function HowYouScore({ data }: { data: MatchInsightsUnlocked }) {
    const rows = data.goals_by_method.filter((row) => row.goals > 0)
    if (rows.length === 0) return null
    const most = Math.max(...rows.map((row) => row.goals))
    return (
        <section className={styles.block} aria-label="How you score">
            <h3 className={styles.blockTitle}>How you score</h3>
            <ul className={styles.methods}>
                {rows.map((row) => (
                    <li key={row.method} className={styles.method}>
                        <span>{row.label}</span>
                        <span className={styles.methodTrack} aria-hidden="true">
                            <span
                                className={styles.methodBar}
                                style={{ width: `${(row.goals / most) * 100}%` }}
                            />
                        </span>
                        <span className={styles.methodCount}>
                            {row.goals}
                            <span className={styles.srOnly}>
                                {row.goals === 1 ? " goal" : " goals"}
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    )
}
