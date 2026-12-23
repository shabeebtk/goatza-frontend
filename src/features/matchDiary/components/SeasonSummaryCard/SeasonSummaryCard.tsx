"use client"

/**
 * SeasonSummaryCard — the payoff for logging matches.
 *
 * Everything else in the diary is a form or a list and should feel like one.
 * This is the thing a player screenshots and sends to a group chat, so it is
 * the one place in the feature worth spending design on.
 *
 * ── Designed for the sparse case ──────────────────────────────
 *
 * Almost every player who sees this in month one will have three matches, not
 * a season. So: the headline never promises more than it has, the results bar
 * is legible at three segments, the stat grid is however many stats they
 * actually logged, and the streak simply is not drawn below two weeks. A card
 * that only looks right full is a card that looks broken to everyone new.
 *
 * ── Sport-agnostic, like everything else here ─────────────────
 *
 * No stat is named in this file. The grid renders whatever `summary.stats`
 * contains, in the order the API sent it — which is the catalog's own order,
 * so the sport's admin decides what leads.
 *
 * That ordering is also how the headline picks its figures. NOT by largest
 * total, which sounds right and is not: a striker's biggest football number is
 * "40 shots", and headlining that over "14 goals" would be technically
 * accurate and completely wrong. The catalog order is a human saying which
 * stats matter for this sport, and that is the question being asked.
 */

import { Fragment, useState } from "react"
import { Icon } from "@iconify/react"

import { countOf, formatStatValue, statNameFor } from "../../matchDiaryMeta"
import type { MatchSummary } from "../../types"
import FormTrend from "../FormTrend/FormTrend"
import Select from "@/shared/components/ui/Select/Select"
import styles from "./SeasonSummaryCard.module.css"

/** Below this it is not a streak, and calling it one cheapens the word. */
const MIN_STREAK_WEEKS = 2

/** How many figures the headline carries beyond the match count. */
const HEADLINE_EXTRAS = 2

/**
 * Thousands separators without `toLocaleString`.
 *
 * Deterministic on purpose: `toLocaleString` reads the runtime's locale, which
 * is not the same on a Node render pass as it is in the browser, and a number
 * that changes between the two is a hydration mismatch on the profile page.
 */
const groupThousands = (value: number): string =>
    String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

/** "14 goals", "10.5km" — the headline form of one stat total. */
const statPhrase = (stat: MatchSummary["stats"][number]): string => {
    // Grouped only for whole numbers: `groupThousands` rounds, which would turn
    // 10.5km into 11km.
    const value =
        stat.value_type === "integer"
            ? groupThousands(stat.total)
            : formatStatValue(stat.total, stat.value_type)

    // A unit is a symbol ("km"), so it butts up against the number and never
    // takes an "s". A name is a word and does.
    if (stat.unit) return `${value}${stat.unit}`
    return `${value} ${statNameFor(stat, stat.total).toLowerCase()}`
}

/** What stood out this season, only what happened. "3 clean sheets", "1 hat-trick". */
export const seasonHighlights = (summary: MatchSummary): string[] =>
    [
        summary.hat_tricks > 0 && countOf(summary.hat_tricks, "hat-trick", "hat-tricks"),
        summary.clean_sheets > 0 &&
            countOf(summary.clean_sheets, "clean sheet", "clean sheets"),
        summary.player_of_match_count > 0 &&
            `${summary.player_of_match_count}× player of the match`,
    ].filter((line): line is string => Boolean(line))

export type SeasonSummaryCardProps = {
    summary: MatchSummary
    /** From the diary settings row; omitted when the viewer has no business with it. */
    streakWeeks?: number
    /** Years the caller can prove the player has entries in. Empty hides the picker. */
    years?: number[]
    /** The selected year, or null for all time. */
    year?: number | null
    onYearChange?: (year: number | null) => void
    /**
     * Owner's own card. Changes the voice — and gates the form sparkline.
     *
     * `summary.form` is the only thing in this payload that is NOT an
     * aggregate: it is ten individual self-ratings, one per match, in order.
     * The rest of the card is totals, and totals are what the showcase toggle
     * publishes. A run of 2s is the most personal number in the diary — how a
     * player felt about their own performance, match by match — and a visiting
     * recruiter reading it match-by-match is a different disclosure from
     * reading a season total.
     *
     * So the chart is the owner's. The API sends `form` to a visitor and the
     * backend calls the whole payload aggregates; this is the client declining
     * to render the one field where that is not quite true.
     */
    isOwn?: boolean
    /** Opens the season's share card. The owner's own card only. */
    onShare?: () => void
    /** Opens the player card for this season, beside Share. The owner's own only. */
    onPlayerCard?: () => void
    /** The stat grid stays behind a "See all stats" toggle. The diary on a phone. */
    compact?: boolean
    /** One column at every width. The diary's narrow right rail. */
    stacked?: boolean
}

export default function SeasonSummaryCard({
    summary,
    streakWeeks,
    years = [],
    year = null,
    onYearChange,
    isOwn = false,
    onShare,
    onPlayerCard,
    compact = false,
    stacked = false,
}: SeasonSummaryCardProps) {
    const [statsOpen, setStatsOpen] = useState(false)

    const {
        total_matches: totalMatches,
        wins,
        draws,
        losses,
        minutes_total: minutesTotal,
        stats,
    } = summary

    const showStats = stats.length > 0 && (!compact || statsOpen)

    // ── Headline ──────────────────────────────────────────────

    const statFigures = stats
        .filter((stat) => stat.total > 0)
        .map(statPhrase)

    // Minutes are last in the queue rather than absent: for a player who logs
    // no stats at all it is the only other number they have, and "12 matches"
    // on its own is a thin headline.
    const extras = [
        ...statFigures,
        ...(minutesTotal > 0
            ? [`${groupThousands(minutesTotal)} ${minutesTotal === 1 ? "minute" : "minutes"}`]
            : []),
    ].slice(0, HEADLINE_EXTRAS)

    // ── Results bar ───────────────────────────────────────────

    // A friendly nobody kept score in is logged with no result, so the recorded
    // results can be fewer than the matches. The fourth band keeps the bar's
    // proportions honest instead of quietly rescaling three numbers to 100%.
    const unrecorded = Math.max(0, totalMatches - wins - draws - losses)

    const bands = [
        { key: "win", label: "W", count: wins },
        { key: "draw", label: "D", count: draws },
        { key: "loss", label: "L", count: losses },
        { key: "none", label: "no result", count: unrecorded },
    ].filter((band) => band.count > 0)

    const highlights = seasonHighlights(summary)

    const showStreak =
        streakWeeks !== undefined && streakWeeks >= MIN_STREAK_WEEKS

    return (
        <div
            className={`${styles.card} ${stats.length > 0 && !compact && !stacked ? styles.cardSplit : ""}`}
        >
            {/* ── Left: the season at a glance ── */}
            <div className={styles.primary}>
                <div className={styles.topRow}>
                    <span className={styles.eyebrow}>
                        {year ? year : "All time"}
                    </span>

                    {years.length > 1 && onYearChange && (
                        <>
                            <Select
                                id="match-summary-year"
                                className={styles.yearSelect}
                                size="sm"
                                aria-label="Show a different year"
                                sheetTitle="Season"
                                value={year != null ? String(year) : ""}
                                onChange={(value) =>
                                    onYearChange(value ? Number(value) : null)
                                }
                                options={[
                                    { value: "", label: "All time" },
                                    ...years.map((option) => ({
                                        value: String(option),
                                        label: String(option),
                                    })),
                                ]}
                            />
                        </>
                    )}

                    {(onPlayerCard || onShare) && (
                        <div className={styles.topActions}>
                            {onPlayerCard && (
                                <button type="button" className={styles.shareBtn} onClick={onPlayerCard}>
                                    <Icon
                                        icon="mdi:card-account-details-star-outline"
                                        width={18}
                                        height={18}
                                        aria-hidden="true"
                                    />
                                    Player card
                                </button>
                            )}
                            {onShare && (
                                <button type="button" className={styles.shareBtn} onClick={onShare}>
                                    <Icon
                                        icon="mdi:share-variant-outline"
                                        width={18}
                                        height={18}
                                        aria-hidden="true"
                                    />
                                    Share
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* The separators are real elements with real spaces around
                    them, not a CSS ::before. Two reasons, and neither is
                    cosmetic: without whitespace between the spans the line has
                    no break opportunity at all and overflows a 320px card, and
                    generated content is not something to rely on a screen
                    reader spacing correctly. Each figure is nowrap, so the line
                    breaks BETWEEN numbers and never through one. The dot is
                    inside the figure it leads to, so the only break is the space
                    before it: a line never ends on a dot with nothing after it. */}
                <p className={styles.headline}>
                    <span className={styles.headlineLead}>
                        {groupThousands(totalMatches)}
                    </span>{" "}
                    {totalMatches === 1 ? "match" : "matches"}
                    {extras.map((figure) => (
                        <Fragment key={figure}>
                            {" "}
                            <span className={styles.headlinePart}>
                                <span
                                    className={styles.headlineSep}
                                    aria-hidden="true"
                                >
                                    ·
                                </span>
                                {"\u00A0"}
                                {figure}
                            </span>
                        </Fragment>
                    ))}
                </p>

                {bands.length > 0 && (
                    <div className={styles.results}>
                        {/* The shape of a season reads faster than its digits —
                            which is why this is a bar and not three numbers. */}
                        <div
                            className={styles.bar}
                            role="img"
                            aria-label={
                                `${wins} won, ${draws} drawn, ${losses} lost` +
                                (unrecorded > 0
                                    ? `, ${unrecorded} with no result recorded`
                                    : "")
                            }
                        >
                            {bands.map((band) => (
                                <span
                                    key={band.key}
                                    className={styles.band}
                                    data-tone={band.key}
                                    style={{
                                        flexGrow: band.count,
                                    }}
                                />
                            ))}
                        </div>

                        <ul className={styles.legend} aria-hidden="true">
                            {bands.map((band) => (
                                <li key={band.key} className={styles.legendItem}>
                                    <span
                                        className={styles.legendDot}
                                        data-tone={band.key}
                                    />
                                    {band.count} {band.label}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {highlights.length > 0 && (
                    <ul className={styles.highlights} aria-label="Season highlights">
                        {highlights.map((line) => (
                            <li key={line}>{line}</li>
                        ))}
                    </ul>
                )}

                {/* Owner only — see `isOwn`. */}
                {isOwn && (
                    <FormTrend ratings={summary.form} className={styles.form} />
                )}

                {showStreak && (
                    <p className={styles.streak}>
                        <Icon
                            icon="mdi:fire"
                            width={16}
                            height={16}
                            aria-hidden="true"
                        />
                        <span>
                            {/* The streak is shared with training: any active
                                week counts, so it never says "played". */}
                            Active {streakWeeks} weeks running
                        </span>
                    </p>
                )}
            </div>

            {compact && stats.length > 0 && (
                <button
                    type="button"
                    className={styles.statsToggle}
                    aria-expanded={statsOpen}
                    onClick={() => setStatsOpen((open) => !open)}
                >
                    {statsOpen ? "Hide stats" : "See all stats"}
                    <Icon
                        icon={statsOpen ? "mdi:chevron-up" : "mdi:chevron-down"}
                        width={16}
                        height={16}
                        aria-hidden="true"
                    />
                </button>
            )}

            {/* ── Right: everything they logged ── */}
            {showStats && (
                <div className={styles.statGrid}>
                    {stats.map((stat) => (
                        <div key={stat.stat_field_id} className={styles.statTile}>
                            <span className={styles.statValue}>
                                {formatStatValue(stat.total, stat.value_type)}
                                {stat.unit && (
                                    <span className={styles.statUnit}>
                                        {stat.unit}
                                    </span>
                                )}
                            </span>
                            <span className={styles.statLabel}>
                                {statNameFor(stat, stat.total)}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

/**
 * The card's own skeleton, at the card's own height.
 *
 * Lives here so it cannot drift from the thing it stands in for — the profile
 * must not jump when the summary lands, and the surest way to keep two heights
 * equal is to make them impossible to edit apart.
 */
export function SeasonSummaryCardSkeleton() {
    return (
        <div
            className={`${styles.card} ${styles.skeleton}`}
            aria-hidden="true"
        >
            <div className={styles.primary}>
                <span className={styles.skelEyebrow} />
                <span className={styles.skelHeadline} />
                <span className={styles.skelBar} />
                <span className={styles.skelLegend} />
            </div>
        </div>
    )
}
