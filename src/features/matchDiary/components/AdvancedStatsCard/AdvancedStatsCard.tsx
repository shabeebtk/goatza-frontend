"use client"

/**
 * AdvancedStatsCard — per-90s, bests and trends, under the season overview on
 * /matches (Pro: person.match_stats). It reads `/matches/insights` with the
 * page's own filters: the year is the season (none picked = every season), and
 * no sport picked lets the server use the player's primary sport.
 *
 * LOCKED is not an error. The server answers `{locked: true, matches}` and
 * nothing else, so the teaser can say how many matches are waiting and show
 * three blurred placeholder rows — shapes only, never a real number.
 *
 * Every number here is the server's. Nothing is recomputed, apart from the
 * delta against last season, which is the difference of two numbers the
 * server sent. A change is always an arrow AND a sign AND words for a screen
 * reader: colour is never the only way it reads.
 */

import { useId, useState } from "react"
import dayjs from "dayjs"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { useEntitlements } from "@/features/plans/hooks/usePlans"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"
import { useMatchInsights } from "../../hooks/useMatchDiary"
import { formatMatchDate, formatMatchDayShort } from "../../matchDates"
import { formatStatValue } from "../../matchDiaryMeta"
import { getMatchDiaryErrorMessage } from "../../services/matches.api"
import {
    MATCH_STATS_FEATURE,
    SELF_RATING_MAX,
    SELF_RATING_MIN,
    type MatchInsightBest,
    type MatchInsightStat,
    type MatchInsightsUnlocked,
} from "../../types"
import { formatRate } from "./formatRate"
import {
    ByFormat,
    HeadToHeadList,
    HomeAway,
    HowYouScore,
    SeasonCompare,
} from "./InsightSections"
import styles from "./AdvancedStatsCard.module.css"

export const PER_90_FOOTNOTE = "Per 90 uses matches where you logged minutes"

/**
 * A stat nobody has logged in scope: nothing in total and no best match. The
 * table lists every stat of the sport, so a midfielder would otherwise get a
 * run of "0 · 0 · 0 · —" rows burying the numbers that matter.
 */
export const isEmptyStat = (stat: MatchInsightStat): boolean =>
    stat.total === 0 && stat.best === null

/**
 * A bar's visible label: "Oct", or "Oct ’25" when the months shown span more
 * than one calendar year (the "All years" filter), so two Octobers can be
 * told apart. `month` is the server's `YYYY-MM`.
 */
export const monthLabel = (month: string, withYear: boolean): string => {
    const day = dayjs(`${month}-01`)
    return withYear ? `${day.format("MMM")} ’${day.format("YY")}` : day.format("MMM")
}

/** This season's per match against last season's, as a signed number, or null. */
export const perMatchDelta = (
    current: number | null,
    previous: number | null | undefined
): number | null => {
    if (current === null || previous === null || previous === undefined) return null
    return Math.round((current - previous) * 100) / 100
}

/** `unit` is what a screen reader hears after the amount: " per match", or nothing. */
function Delta({
    value,
    season,
    text = formatRate(Math.abs(value)),
    unit = " per match",
}: {
    value: number
    season: number
    text?: string
    unit?: string
}) {
    if (value === 0) {
        return (
            <span className={`${styles.delta} ${styles.deltaSame}`} aria-label={`Same as ${season}`}>
                = 0
            </span>
        )
    }
    const up = value > 0
    return (
        <span
            className={`${styles.delta} ${up ? styles.deltaUp : styles.deltaDown}`}
            aria-label={`${up ? "Up" : "Down"} ${text}${unit} on ${season}`}
        >
            {up ? "▲" : "▼"} {text}
        </span>
    )
}

// ── States ────────────────────────────────────────────────────

export function AdvancedStatsSkeleton() {
    return (
        <div className={`${styles.card} ${styles.skeleton}`} aria-hidden="true">
            <span className={styles.skelTitle} />
            <span className={styles.skelRow} />
            <span className={styles.skelRow} />
            <span className={styles.skelRow} />
        </div>
    )
}

function LockedTeaser({ matches }: { matches: number }) {
    const { data: entitlements } = useEntitlements()
    const userId = useAuthStore((s) => s.user?.id ?? "")

    const openUpgrade = () =>
        openUpgradeForKey(MATCH_STATS_FEATURE, entitlements, {
            name: "Advanced match stats",
            message: "Per-90s, your best matches and your trends come with Pro.",
            account: { type: "person", id: userId },
        })

    return (
        <section className={styles.card} aria-labelledby="advanced-stats-title">
            <div className={styles.head}>
                <h2 id="advanced-stats-title" className={styles.title}>
                    Advanced stats <ProBadge size="sm" />
                </h2>
                <p className={styles.sub}>
                    {matches} {matches === 1 ? "match" : "matches"} logged
                </p>
            </div>

            <div className={styles.teaser}>
                {/* Shapes only. A blurred real number is still a number. */}
                <ul className={styles.ghostRows} aria-hidden="true">
                    {[0, 1, 2].map((index) => (
                        <li key={index} className={styles.ghostRow}>
                            <span className={styles.ghostName} />
                            <span className={styles.ghostCell} />
                            <span className={styles.ghostCell} />
                            <span className={styles.ghostCell} />
                        </li>
                    ))}
                </ul>
                <button type="button" className={styles.teaserCta} onClick={openUpgrade}>
                    See your per-90s, bests and trends with Pro
                    <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
                </button>
            </div>
        </section>
    )
}

// ── The unlocked card ─────────────────────────────────────────

function BestCell({
    best,
    stat,
    onOpenMatch,
}: {
    best: MatchInsightBest | null
    stat: MatchInsightStat
    onOpenMatch: (best: MatchInsightBest) => void
}) {
    if (!best) return <span className={styles.muted}>—</span>

    const value = formatStatValue(best.value, stat.value_type)
        const against = best.opponent_name ? ` against ${best.opponent_name}` : ""

    return (
        <button
            type="button"
            className={styles.bestBtn}
            onClick={() => onOpenMatch(best)}
            aria-label={`Best ${stat.name}: ${value}${against} on ${formatMatchDate(best.date)}. Open the match`}
        >
            <span className={styles.bestValue}>{value}</span>
            <span className={styles.bestDate}>{formatMatchDayShort(best.date)}</span>
        </button>
    )
}

function StatTable({
    data,
    onOpenMatch,
}: {
    data: MatchInsightsUnlocked
    onOpenMatch: (best: MatchInsightBest) => void
}) {
    const tableId = useId()
    const [showEmpty, setShowEmpty] = useState(false)

    const previous = data.previous
    const previousPerMatch = new Map(
        (previous?.per_stat ?? []).map((row) => [row.field_id, row.per_match])
    )

    // The logged stats first, in the server's order; the empty ones wait under
    // a button and open just above it, so nothing already on screen moves.
    // When nothing at all is logged every row shows: hiding them all would
    // leave an empty table.
    const filled = data.per_stat.filter((stat) => !isEmptyStat(stat))
    const empty = data.per_stat.filter(isEmptyStat)
    const canHide = filled.length > 0 && empty.length > 0
    const rows = !canHide ? data.per_stat : showEmpty ? [...filled, ...empty] : filled

    return (
        <div className={styles.tableWrap}>
            {previous && (
                <p className={styles.legend}>
                    ▲▼ per match vs {previous.season}
                </p>
            )}
            <table id={tableId} className={styles.table}>
                <caption className={styles.srOnly}>Your stats this season</caption>
                <thead>
                    <tr>
                        <th scope="col">Stat</th>
                        <th scope="col">Total</th>
                        <th scope="col">Per match</th>
                        <th scope="col">Per 90</th>
                        <th scope="col">Best</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((stat) => {
                        const delta = previous
                            ? perMatchDelta(stat.per_match, previousPerMatch.get(stat.field_id))
                            : null
                        return (
                            <tr key={stat.field_id}>
                                <th scope="row" className={styles.statName}>
                                    {stat.name}
                                    {stat.unit && <span className={styles.unit}> ({stat.unit})</span>}
                                </th>
                                <td>{formatStatValue(stat.total, stat.value_type)}</td>
                                <td>
                                    <span className={styles.rate}>{formatRate(stat.per_match)}</span>
                                    {previous && delta !== null && (
                                        <Delta value={delta} season={previous.season} />
                                    )}
                                </td>
                                <td>{formatRate(stat.per_90)}</td>
                                <td>
                                    <BestCell best={stat.best} stat={stat} onOpenMatch={onOpenMatch} />
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
            {canHide && (
                <button
                    type="button"
                    className={styles.moreBtn}
                    aria-expanded={showEmpty}
                    aria-controls={tableId}
                    onClick={() => setShowEmpty((open) => !open)}
                >
                    {showEmpty
                        ? "Show fewer"
                        : `Show ${empty.length} more ${empty.length === 1 ? "stat" : "stats"}`}
                    <Icon
                        icon={showEmpty ? "mdi:chevron-up" : "mdi:chevron-down"}
                        width={18}
                        height={18}
                        aria-hidden="true"
                    />
                </button>
            )}
            {data.per_stat.some((stat) => stat.value_type === "integer") && (
                <p className={styles.footnote}>{PER_90_FOOTNOTE}</p>
            )}
        </div>
    )
}

const TREND_HEIGHT = 40
const TREND_PAD_Y = 6

function RatingTrend({ data }: { data: MatchInsightsUnlocked }) {
    const { average, trend } = data.rating
    if (average === null && trend.length === 0) return null

    const span = SELF_RATING_MAX - SELF_RATING_MIN
    const y = (rating: number) =>
        TREND_PAD_Y + (1 - (rating - SELF_RATING_MIN) / span) * (TREND_HEIGHT - TREND_PAD_Y * 2)
    const x = (index: number) =>
        trend.length === 1 ? 50 : 4 + (index / (trend.length - 1)) * 92
    const points = trend.map((point, index) => `${x(index)},${y(point.rating)}`).join(" ")

    return (
        <section className={styles.block} aria-label="Your rating">
            <div className={styles.blockHead}>
                <h3 className={styles.blockTitle}>Rating</h3>
                {average !== null && (
                    <span className={styles.average}>
                        Avg <strong>{average}</strong>
                        <span className={styles.muted}> / {SELF_RATING_MAX}</span>
                    </span>
                )}
            </div>
            {trend.length >= 2 && (
                <svg
                    className={styles.trend}
                    viewBox={`0 0 100 ${TREND_HEIGHT}`}
                    preserveAspectRatio="none"
                    role="img"
                    aria-label={`Your last ${trend.length} ratings, oldest first: ${trend
                        .map((point) => point.rating)
                        .join(", ")}`}
                >
                    <line
                        className={styles.trendGuide}
                        x1="0"
                        x2="100"
                        y1={y(3)}
                        y2={y(3)}
                        vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                        className={styles.trendLine}
                        points={points}
                        vectorEffect="non-scaling-stroke"
                    />
                </svg>
            )}
        </section>
    )
}

function ByMonth({ data }: { data: MatchInsightsUnlocked }) {
    if (data.by_month.length === 0) return null
    const most = Math.max(1, ...data.by_month.map((month) => month.matches))
    const withYear = new Set(data.by_month.map((month) => month.month.slice(0, 4))).size > 1

    return (
        <section className={styles.block} aria-label="By month">
            <h3 className={styles.blockTitle}>By month</h3>
            <ol className={`${styles.months} ${withYear ? styles.monthsWithYear : ""}`}>
                {data.by_month.map((month) => {
                    const label = dayjs(`${month.month}-01`)
                    return (
                        <li
                            key={month.month}
                            className={styles.month}
                            aria-label={`${label.format("MMMM YYYY")}: ${month.matches} ${
                                month.matches === 1 ? "match" : "matches"
                            }, ${month.wins} won, ${month.draws} drawn, ${month.losses} lost`}
                        >
                            <span className={styles.monthTrack} aria-hidden="true">
                                <span
                                    className={styles.monthBar}
                                    style={{ height: `${(month.matches / most) * 100}%` }}
                                />
                            </span>
                            <span className={styles.monthCount} aria-hidden="true">
                                {month.matches}
                            </span>
                            <span className={styles.monthLabel} aria-hidden="true">
                                {monthLabel(month.month, withYear)}
                            </span>
                            <span className={styles.monthWdl} aria-hidden="true">
                                <span>{month.wins}W</span>
                                <span>{month.draws}D</span>
                                <span>{month.losses}L</span>
                            </span>
                        </li>
                    )
                })}
            </ol>
        </section>
    )
}

function ByMatchType({ data }: { data: MatchInsightsUnlocked }) {
    if (data.by_match_type.length === 0) return null

    return (
        <section className={styles.block} aria-label="By match type">
            <h3 className={styles.blockTitle}>By match type</h3>
            <ul className={styles.types}>
                {data.by_match_type.map((row) => (
                    <li key={row.match_type} className={styles.type}>
                        <span className={styles.typeLabel}>{row.label}</span>
                        <span className={styles.typeCounts}>
                            {row.matches} {row.matches === 1 ? "match" : "matches"} · {row.wins}W{" "}
                            {row.draws}D {row.losses}L
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    )
}

// ── The card ──────────────────────────────────────────────────

export default function AdvancedStatsCard({
    filters,
    onOpenMatch,
}: {
    filters: { year?: number; sportId?: string }
    /** A "Best" was tapped: open that match in the page's detail modal. */
    onOpenMatch: (best: MatchInsightBest) => void
}) {
    const insights = useMatchInsights({ year: filters.year, sportId: filters.sportId })

    if (insights.isPending) return <AdvancedStatsSkeleton />

    if (insights.isError && !insights.data) {
        return (
            <section className={`${styles.card} ${styles.calm}`} aria-label="Advanced stats">
                <p className={styles.calmText}>
                    Couldn&apos;t load your advanced stats. {getMatchDiaryErrorMessage(insights.error)}
                </p>
                <button type="button" className={styles.retry} onClick={() => void insights.refetch()}>
                    Try again
                </button>
            </section>
        )
    }

    const data = insights.data
    if (!data || data.matches === 0) return null
    if (data.locked) return <LockedTeaser matches={data.matches} />

    return (
        <section className={styles.card} aria-labelledby="advanced-stats-title">
            <div className={styles.head}>
                <h2 id="advanced-stats-title" className={styles.title}>
                    Advanced stats
                </h2>
                <p className={styles.sub}>
                    {data.matches} {data.matches === 1 ? "match" : "matches"}
                    {data.minutes_total > 0 && ` · ${data.minutes_total.toLocaleString("en-IN")} min`}
                </p>
            </div>

            {data.per_stat.length > 0 && <StatTable data={data} onOpenMatch={onOpenMatch} />}
            <RatingTrend data={data} />
            <ByMonth data={data} />
            <HomeAway data={data} />
            <ByFormat data={data} />
            <ByMatchType data={data} />
            <HeadToHeadList data={data} />
            <SeasonCompare
                data={data}
                renderDelta={(value, season, text) => (
                    <Delta value={value} season={season} text={text} unit="" />
                )}
            />
            <HowYouScore data={data} />
        </section>
    )
}
