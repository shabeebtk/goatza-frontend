"use client"

/**
 * The weekly overview, /training/history?tab=progress: sessions and minutes
 * per week, oldest first, the current (unfinished) week last.
 *
 * - Range chips 4W · 12W · 26W · 52W; one past the free history carries a
 *   lock + "Pro" and opens the upgrade sheet without changing the range.
 * - Two charts, one y axis each (sessions and minutes never share one), on
 *   the same x positions: looking at a week in one shows it in both.
 * - The current week is outlined, never another hue, and labelled
 *   "This week". A week with a played match carries a ball above its
 *   sessions bar; the legend says what it means.
 * - Bars are HTML in flex slots (a 2px gap, rounded tops on the baseline);
 *   gridlines and ticks are rounded. `role="img"` carries a sentence per chart
 *   and a visually hidden table carries every week.
 */

import { Fragment, useRef, useState } from "react"
import { Icon } from "@iconify/react"

import { useChartFocus, type ChartFocus } from "../../hooks/useChartFocus"
import { useTrainingCatalog, useWeeklyProgress } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import type { ProgressWeek, ProgressWeeks } from "../../types"
import { formatDay } from "../../utils/format"
import {
    isWeeksLocked,
    niceTicks,
    weekTooltipParts,
    weeklySentence,
    weeklyTotalsLine,
    WEEK_RANGES,
    yPercent,
} from "../../utils/progressChart"
import { formatNumber } from "../../utils/units"
import { RetryState } from "../Controls/Controls"
import styles from "./WeeklyProgress.module.css"

export default function WeeklyProgress() {
    const { today } = useTrainingUnits()
    const { data: catalog } = useTrainingCatalog()
    const openUpgrade = useTrainingUpgrade()
    const [weeks, setWeeks] = useState<ProgressWeeks>(12)
    const query = useWeeklyProgress(weeks)
    const historyDays = catalog?.limits.history_days ?? null
    const data = query.data

    const pick = (next: ProgressWeeks) => {
        if (isWeeksLocked(next, historyDays)) {
            openUpgrade("history")
            return
        }
        setWeeks(next)
    }

    return (
        <section className={styles.section} aria-label="Progress">
            <div className={styles.chips} role="group" aria-label="Range">
                {WEEK_RANGES.map((range) => {
                    const locked = isWeeksLocked(range.weeks, historyDays)
                    return (
                        <button
                            key={range.weeks}
                            type="button"
                            className={styles.chip}
                            data-locked={locked || undefined}
                            aria-pressed={locked ? undefined : range.weeks === weeks}
                            aria-label={`${range.label}, ${range.long}${locked ? ", Pro" : ""}`}
                            aria-haspopup={locked ? "dialog" : undefined}
                            onClick={() => pick(range.weeks)}
                        >
                            {range.label}
                            {locked && (
                                <span className={styles.lock} aria-hidden="true">
                                    <Icon icon="mdi:lock" width={11} height={11} />
                                    Pro
                                </span>
                            )}
                        </button>
                    )
                })}
            </div>

            {query.isPending ? (
                <div className={styles.skeletons} aria-busy="true">
                    <div className={styles.skeleton} data-size="line" />
                    <div className={styles.skeleton} />
                    <div className={styles.skeleton} />
                </div>
            ) : query.isError && !data ? (
                <RetryState message="Couldn't load your weeks." onRetry={() => void query.refetch()} />
            ) : data ? (
                <div className={styles.body} data-stale={query.isPlaceholderData || undefined} aria-busy={query.isPlaceholderData || undefined}>
                    {data.totals.sessions === 0 ? (
                        <div className={styles.empty}>
                            <Icon icon="mdi:chart-bar" width={32} height={32} aria-hidden="true" />
                            <p>Your weeks will show here after your first session.</p>
                        </div>
                    ) : (
                        <>
                            <p className={styles.totals}>{weeklyTotalsLine(data.totals)}</p>
                            <WeeklyCharts weeks={data.weeks} today={today} />
                        </>
                    )}
                    {data.range.limited && (
                        <div className={styles.limited}>
                            <Icon icon="mdi:lock-outline" width={16} height={16} aria-hidden="true" />
                            <p>Older sessions are kept. See them with Pro.</p>
                            <button type="button" className={styles.linkBtn} onClick={() => openUpgrade("history")}>
                                See plans
                            </button>
                        </div>
                    )}
                </div>
            ) : null}
        </section>
    )
}

/** Slot i's centre in percent: n equal columns. */
const slotCentres = (count: number) => Array.from({ length: count }, (_, index) => ((index + 0.5) / count) * 100)

function WeeklyCharts({ weeks, today }: { weeks: ProgressWeek[]; today: string }) {
    const rootRef = useRef<HTMLDivElement | null>(null)
    const focus = useChartFocus(weeks.length, rootRef)
    const positions = slotCentres(weeks.length)
    const anyMatch = weeks.some((week) => week.matches > 0)

    return (
        <div className={styles.charts} ref={rootRef} style={{ ["--slots" as string]: weeks.length }}>
            <BarChart
                id="sessions"
                title="Sessions per week"
                unit={["session", "sessions"]}
                value={(week) => week.sessions}
                weeks={weeks}
                today={today}
                focus={focus}
                positions={positions}
                matches
            />
            <BarChart
                id="minutes"
                title="Minutes per week"
                unit={["minute", "minutes"]}
                value={(week) => week.minutes}
                weeks={weeks}
                today={today}
                focus={focus}
                positions={positions}
            />
            {anyMatch && (
                <p className={styles.legend}>
                    <Icon icon="mdi:soccer" width={14} height={14} aria-hidden="true" />
                    Match that week
                </p>
            )}
        </div>
    )
}

function BarChart({
    id,
    title,
    unit,
    value,
    weeks,
    today,
    focus,
    positions,
    matches = false,
}: {
    id: string
    title: string
    unit: [string, string]
    value: (week: ProgressWeek) => number
    weeks: ProgressWeek[]
    today: string
    focus: ChartFocus
    positions: number[]
    matches?: boolean
}) {
    const values = weeks.map(value)
    const ticks = niceTicks(0, Math.max(0, ...values), { integer: true })
    const top = ticks[ticks.length - 1]
    const last = weeks.length - 1
    const middle = weeks.length >= 8 ? Math.floor(weeks.length / 2) : null
    const active = focus.active
    const showTip = active !== null && focus.source === id
    const titleId = `weekly-${id}-title`

    return (
        <div className={styles.chart} data-matches={matches || undefined}>
            <h3 id={titleId} className={styles.chartTitle}>
                {title}
            </h3>
            <div className={styles.stage}>
                <div className={styles.figure} role="img" aria-label={weeklySentence(title, weeks, value, unit, today)}>
                    <div className={styles.frame}>
                        <div className={styles.yAxis}>
                            {ticks.map((tick) => (
                                <span key={tick} className={styles.yTick} style={{ bottom: `${yPercent(tick, ticks)}%` }}>
                                    {formatNumber(tick)}
                                </span>
                            ))}
                        </div>
                        <div className={styles.plot}>
                            {ticks.map((tick) => (
                                <span key={tick} className={styles.grid} style={{ bottom: `${yPercent(tick, ticks)}%` }} />
                            ))}
                            <div className={styles.bars}>
                                {weeks.map((week, index) => {
                                    const height = top > 0 ? (value(week) / top) * 100 : 0
                                    return (
                                        <div
                                            key={week.start}
                                            className={styles.slot}
                                            data-active={active === index || undefined}
                                            data-testid={`${id}-week`}
                                        >
                                            <div className={styles.column} style={{ height: `${height}%` }}>
                                                {matches && week.matches > 0 && (
                                                    <Icon
                                                        icon="mdi:soccer"
                                                        className={styles.match}
                                                        aria-hidden="true"
                                                        data-testid="match-icon"
                                                    />
                                                )}
                                                {value(week) > 0 && (
                                                    <span className={styles.bar} data-current={index === last || undefined} />
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    </div>
                    <div className={styles.xAxis}>
                        {weeks.length > 0 && (
                            <span className={styles.xTick} data-edge="start" style={{ left: 0 }}>
                                {formatDay(weeks[0].start, today)}
                            </span>
                        )}
                        {middle !== null && (
                            <span className={styles.xTick} style={{ left: `${positions[middle]}%` }}>
                                {formatDay(weeks[middle].start, today)}
                            </span>
                        )}
                        {weeks.length > 1 && (
                            <span className={styles.xTick} data-edge="end" style={{ left: "100%" }}>
                                This week
                            </span>
                        )}
                    </div>
                </div>

                <div className={styles.hitBox}>
                    <div
                        className={styles.hit}
                        tabIndex={0}
                        role="group"
                        aria-label={`${title}. Use the arrow keys to move between weeks.`}
                        data-testid={`${id}-hit`}
                        {...focus.handlers(id, positions)}
                    />
                    {showTip && active !== null && (
                        <div className={styles.tooltip} style={{ ["--x" as string]: `${positions[active]}%` }} role="status">
                            {active === last && <p className={styles.tipLead}>This week</p>}
                            <WeekTip week={weeks[active]} today={today} />
                        </div>
                    )}
                </div>
            </div>

            <table className="sr-only">
                <caption>{title}</caption>
                <thead>
                    <tr>
                        <th scope="col">Week of</th>
                        <th scope="col">{unit[1].charAt(0).toUpperCase() + unit[1].slice(1)}</th>
                        {matches && <th scope="col">Matches</th>}
                    </tr>
                </thead>
                <tbody>
                    {weeks.map((week, index) => (
                        <tr key={week.start}>
                            <th scope="row">
                                {formatDay(week.start, today)}
                                {index === last ? " (this week)" : ""}
                            </th>
                            <td>{formatNumber(value(week))}</td>
                            {matches && <td>{formatNumber(week.matches)}</td>}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

/**
 * "Week of 30 Nov" on its own line, then the facts, each kept whole so a line
 * breaks after a "·", never before one. Read as one sentence: "Week of 30 Nov:
 * 2 sessions · 80 min · 1 match".
 */
function WeekTip({ week, today }: { week: ProgressWeek; today: string }) {
    const parts = weekTooltipParts(week, today)
    return (
        <p className={styles.tipText}>
            <span className={styles.tipWeek}>
                {parts.week}
                <span className="sr-only">:</span>
            </span>{" "}
            {parts.facts.map((fact, index) => (
                <Fragment key={index}>
                    {index > 0 && " "}
                    <span className={styles.tipFact}>
                        {fact}
                        {index < parts.facts.length - 1 && " ·"}
                    </span>
                </Fragment>
            ))}
        </p>
    )
}
