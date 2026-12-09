"use client"

/**
 * A drill's progress, on its page under "Your bests": one value per session
 * over time (the session's best for the metric), the all-time best as a
 * dashed reference line, and left / right as two lines for a one-sided drill.
 *
 * - Chips: the metric (when the drill has more than one), the bucket ("30 s",
 *   "20 m"; when there are several) and the range. A range past the free
 *   history carries a lock + "Pro" and opens the upgrade sheet WITHOUT
 *   changing the range.
 * - x is real time: a fortnight off is a gap. y is in the player's units with
 *   rounded ticks; a time to beat says "Lower is better" (the axis is never
 *   flipped).
 * - A new metric, bucket or range keeps the last chart on screen, dimmed,
 *   until the answer lands (no flash).
 * - Hand-built: SVG lines in a stretched viewBox with non-scaling strokes,
 *   HTML markers and labels (a circle in a stretched viewBox is an ellipse).
 *   `role="img"` carries a sentence, and a visually hidden table carries
 *   every value.
 */

import { useRef, useState } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import { useChartFocus } from "../../hooks/useChartFocus"
import { useExerciseProgress, useTrainingCatalog } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import type { ExerciseProgress as Progress, ProgressDays, ProgressPoint, Units } from "../../types"
import { formatDay, formatWeekdayDay } from "../../utils/format"
import {
    axisScale,
    bucketChipLabel,
    DAY_RANGES,
    formatChange,
    formatProgressValue,
    isDaysLocked,
    niceTicks,
    pbLabelPlacement,
    progressSentence,
    sideName,
    timeDomain,
    timeTicks,
    xPercent,
    yPercent,
} from "../../utils/progressChart"
import { RetryState } from "../Controls/Controls"
import styles from "./ExerciseProgress.module.css"

type Choice = { metric: string | null; bucket: number | null; days: ProgressDays }

type Props = {
    exercise: { id: string; category: { key: string } }
    /** Logged at least once (the detail's `last`). Never logged: the empty line, no request. */
    logged: boolean
}

/** What the bucket chips choose, for their group's name. */
const BUCKET_GROUP: Record<string, string> = {
    most_in_time: "Time limit",
    most_rounds: "Time limit",
    fastest_over: "Distance",
    most_made: "Attempts",
}

/** Markers on every point up to this many sessions; past it, only the ends and the one looked at. */
const ALL_MARKERS_UP_TO = 24

export default function ExerciseProgress({ exercise, logged }: Props) {
    const { units, today } = useTrainingUnits()
    const { data: catalog } = useTrainingCatalog()
    const openUpgrade = useTrainingUpgrade()
    const [choice, setChoice] = useState<Choice>({ metric: null, bucket: null, days: 90 })
    const query = useExerciseProgress(exercise.id, choice, { enabled: logged })
    const historyDays = catalog?.limits.history_days ?? null
    const data = query.data
    const categoryKey = exercise.category.key

    const pickRange = (days: ProgressDays) => {
        if (isDaysLocked(days, historyDays)) {
            openUpgrade("history")
            return
        }
        setChoice((current) => ({ ...current, days }))
    }

    return (
        <section className={styles.section} aria-labelledby="ex-progress">
            <h2 id="ex-progress" className={styles.sectionTitle}>
                Progress
            </h2>

            {!logged && (
                <p className={styles.empty}>
                    <Icon icon="mdi:chart-line" width={20} height={20} aria-hidden="true" />
                    Log this drill twice to see your progress.
                </p>
            )}

            {data && (data.metrics.length > 1 || data.buckets.length > 1) && (
                <div className={styles.chipRows}>
                    {data.metrics.length > 1 && (
                        <div className={styles.chips} role="group" aria-label="What to chart">
                            {data.metrics.map((metric) => (
                                <button
                                    key={metric.key}
                                    type="button"
                                    className={styles.chip}
                                    aria-pressed={metric.key === data.metric.key}
                                    onClick={() => setChoice((current) => ({ ...current, metric: metric.key, bucket: null }))}
                                >
                                    {metric.label}
                                </button>
                            ))}
                        </div>
                    )}
                    {data.buckets.length > 1 && (
                        <div className={styles.chips} role="group" aria-label={BUCKET_GROUP[data.metric.key] ?? "Which one"}>
                            {data.buckets.map((row) => (
                                <button
                                    key={row.bucket}
                                    type="button"
                                    className={styles.chip}
                                    aria-pressed={row.bucket === data.bucket}
                                    onClick={() => setChoice((current) => ({ ...current, metric: data.metric.key, bucket: row.bucket }))}
                                >
                                    {bucketChipLabel(data.metric.key, row, units)}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {logged && (
                <div className={styles.chips} role="group" aria-label="Range">
                    {DAY_RANGES.map((range) => {
                        const locked = isDaysLocked(range.days, historyDays)
                        return (
                            <button
                                key={range.days}
                                type="button"
                                className={styles.chip}
                                data-locked={locked || undefined}
                                aria-pressed={locked ? undefined : range.days === choice.days}
                                aria-label={`${range.label}, ${range.long}${locked ? ", Pro" : ""}`}
                                aria-haspopup={locked ? "dialog" : undefined}
                                onClick={() => pickRange(range.days)}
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
            )}

            {!logged ? null : query.isPending ? (
                <div className={styles.skeleton} aria-busy="true" aria-label="Loading your progress" />
            ) : query.isError && !data ? (
                <RetryState message="Couldn't load your progress." onRetry={() => void query.refetch()} />
            ) : data ? (
                <div className={styles.body} data-stale={query.isPlaceholderData || undefined} aria-busy={query.isPlaceholderData || undefined}>
                    <ProgressBody data={data} units={units} today={today} categoryKey={categoryKey} />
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

// ── The title, the change and the chart ───────────────────────

function ProgressBody({
    data,
    units,
    today,
    categoryKey,
}: {
    data: Progress
    units: Units
    today: string
    categoryKey: string
}) {
    const { metric } = data
    const lines = data.series.filter((row) => row.points.length > 0)
    const drawable = data.bucket !== null && lines.some((row) => row.points.length >= 2)
    const value = (v: number) => formatProgressValue(metric, v, units, categoryKey)

    return (
        <>
            <div className={styles.titleRow}>
                <h3 className={styles.chartTitle}>{metric.label}</h3>
                {metric.best === "min" && <p className={styles.hint}>Lower is better</p>}
            </div>

            {!drawable ? (
                <p className={styles.empty}>
                    <Icon icon="mdi:chart-line" width={20} height={20} aria-hidden="true" />
                    Log this drill twice to see your progress.
                </p>
            ) : (
                <>
                    <ul className={styles.changes}>
                        {lines
                            .filter((row) => row.points.length >= 2)
                            .map((row) => {
                                const first = row.points[0].value
                                const latest = row.points[row.points.length - 1].value
                                return (
                                    <li key={row.side || "one"} className={styles.change}>
                                        {row.side && <span className={styles.changeSide}>{sideName(row.side)}</span>}
                                        <span>
                                            First {value(first)} → latest {value(latest)}
                                        </span>
                                        <strong className={styles.changeWords}>
                                            {formatChange(metric, first, latest, units, categoryKey)}
                                        </strong>
                                    </li>
                                )
                            })}
                    </ul>
                    <LineChart data={data} units={units} today={today} categoryKey={categoryKey} />
                </>
            )}
        </>
    )
}

type Stop = {
    key: string
    date: string
    sessionId: string
    x: number
    values: { side: string; value: number }[]
}

/** One stop per session (left and right of a session share it), by date. */
const stopsOf = (data: Progress, domain: ReturnType<typeof timeDomain>): Stop[] => {
    const byKey = new Map<string, Stop>()
    const order: Stop[] = []
    for (const row of data.series) {
        for (const point of row.points) {
            const key = `${point.date}|${point.session_id}`
            let stop = byKey.get(key)
            if (!stop) {
                stop = { key, date: point.date, sessionId: point.session_id, x: xPercent(point.date, domain), values: [] }
                byKey.set(key, stop)
                order.push(stop)
            }
            stop.values.push({ side: row.side, value: point.value })
        }
    }
    return order.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

const SIDE_ORDER = ["", "left", "right"]

function LineChart({
    data,
    units,
    today,
    categoryKey,
}: {
    data: Progress
    units: Units
    today: string
    categoryKey: string
}) {
    const { metric, pb } = data
    const perSide = data.per_side
    const lines = data.series
        .filter((row) => row.points.length > 0)
        .sort((a, b) => SIDE_ORDER.indexOf(a.side) - SIDE_ORDER.indexOf(b.side))
    const allPoints: ProgressPoint[] = lines.flatMap((row) => row.points)
    const firstDate = allPoints.map((point) => point.date).sort()[0] ?? null
    const domain = timeDomain(data.range.days_shown, firstDate, today)
    const stops = stopsOf(data, domain)
    const rootRef = useRef<HTMLDivElement | null>(null)
    const focus = useChartFocus(stops.length, rootRef)

    const raw = allPoints.map((point) => point.value)
    if (pb) raw.push(pb.value)
    const scale = axisScale(metric.field, units, Math.max(...raw))
    const axisValues = raw.map(scale.toAxis)
    const ticks = niceTicks(Math.min(...axisValues), Math.max(...axisValues), { integer: scale.integer })
    const y = (value: number) => yPercent(scale.toAxis(value), ticks)

    const value = (v: number) => formatProgressValue(metric, v, units, categoryKey)
    const sentence = progressSentence(data, units, today, categoryKey) ?? metric.label
    const markersEverywhere = stops.length <= ALL_MARKERS_UP_TO
    const active = focus.active !== null ? stops[focus.active] : null

    // Direct labels at each line's end, nudged apart when the ends are close.
    const ends = perSide
        ? lines.map((row) => {
              const last = row.points[row.points.length - 1]
              return { side: row.side, x: xPercent(last.date, domain), y: y(last.value) }
          })
        : []
    if (ends.length === 2 && Math.abs(ends[0].y - ends[1].y) < 12) {
        const [high, low] = ends[0].y >= ends[1].y ? [ends[0], ends[1]] : [ends[1], ends[0]]
        const middle = (high.y + low.y) / 2
        high.y = Math.min(100, middle + 6)
        low.y = Math.max(0, middle - 6)
    }

    const pbY = pb ? y(pb.value) : null
    const pbPlace =
        pbY !== null
            ? pbLabelPlacement(
                  pbY,
                  allPoints.map((point) => ({ x: xPercent(point.date, domain), y: y(point.value) }))
              )
            : null

    return (
        <div className={styles.chart} ref={rootRef} data-per-side={perSide || undefined}>
            {perSide && (
                <ul className={styles.legend} aria-hidden="true">
                    {lines.map((row) => (
                        <li key={row.side}>
                            <span className={styles.legendKey} data-side={row.side} />
                            {sideName(row.side)}
                        </li>
                    ))}
                </ul>
            )}

            <div className={styles.stage}>
                <div className={styles.figure} role="img" aria-label={sentence}>
                    <div className={styles.frame}>
                        <div className={styles.yAxis}>
                            {ticks.map((tick) => (
                                <span key={tick} className={styles.yTick} style={{ bottom: `${yPercent(tick, ticks)}%` }}>
                                    {scale.label(tick)}
                                </span>
                            ))}
                        </div>
                        <div className={styles.plot}>
                            <svg className={styles.svg} viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
                                {ticks.map((tick) => {
                                    const at = 100 - yPercent(tick, ticks)
                                    return (
                                        <line
                                            key={tick}
                                            x1={0}
                                            x2={100}
                                            y1={at}
                                            y2={at}
                                            className={styles.grid}
                                            vectorEffect="non-scaling-stroke"
                                        />
                                    )
                                })}
                                {pbY !== null && (
                                    <line
                                        x1={0}
                                        x2={100}
                                        y1={100 - pbY}
                                        y2={100 - pbY}
                                        className={styles.pbLine}
                                        vectorEffect="non-scaling-stroke"
                                        data-testid="pb-line"
                                    />
                                )}
                                {active && (
                                    <line
                                        x1={active.x}
                                        x2={active.x}
                                        y1={0}
                                        y2={100}
                                        className={styles.crosshair}
                                        vectorEffect="non-scaling-stroke"
                                    />
                                )}
                                {lines.map((row) => (
                                    <polyline
                                        key={row.side || "one"}
                                        points={row.points.map((point) => `${xPercent(point.date, domain)},${100 - y(point.value)}`).join(" ")}
                                        className={styles.line}
                                        data-side={row.side || undefined}
                                        data-testid={`series-${row.side || "one"}`}
                                        vectorEffect="non-scaling-stroke"
                                    />
                                ))}
                            </svg>

                            {pb && pbY !== null && pbPlace && (
                                <span
                                    className={styles.pbLabel}
                                    data-end={pbPlace.end}
                                    data-below={pbPlace.below || undefined}
                                    style={{ bottom: `${pbY}%` }}
                                >
                                    Best {value(pb.value)}
                                </span>
                            )}

                            {lines.map((row) =>
                                row.points.map((point, index) => {
                                    const isLast = index === row.points.length - 1
                                    const isActive = active?.sessionId === point.session_id && active.date === point.date
                                    if (!markersEverywhere && !isLast && !isActive) return null
                                    return (
                                        <span
                                            key={`${row.side}-${point.session_id}-${point.date}`}
                                            className={styles.dot}
                                            data-side={row.side || undefined}
                                            data-active={isActive || undefined}
                                            style={{ left: `${xPercent(point.date, domain)}%`, bottom: `${y(point.value)}%` }}
                                        />
                                    )
                                })
                            )}

                            {ends.map((end) => (
                                <span key={end.side} className={styles.endLabel} style={{ left: `${end.x}%`, bottom: `${end.y}%` }}>
                                    {sideName(end.side)}
                                </span>
                            ))}
                        </div>
                    </div>
                    <div className={styles.xAxis}>
                        {timeTicks(domain).map((date, index, all) => (
                            <span
                                key={date}
                                className={styles.xTick}
                                data-edge={index === 0 ? "start" : index === all.length - 1 ? "end" : undefined}
                                style={{ left: `${xPercent(date, domain)}%` }}
                            >
                                {formatDay(date, today)}
                            </span>
                        ))}
                    </div>
                </div>

                <div className={styles.hitBox}>
                    <div
                        className={styles.hit}
                        tabIndex={0}
                        role="group"
                        aria-label="Sessions on the chart. Use the arrow keys to move between them."
                        data-testid="progress-hit"
                        {...focus.handlers(
                            "line",
                            stops.map((stop) => stop.x)
                        )}
                    />
                    {active && (
                        <div
                            className={styles.tooltip}
                            data-pinned={focus.pinned || undefined}
                            style={{ ["--x" as string]: `${active.x}%` }}
                            role="status"
                        >
                            <p className={styles.tipDate}>{formatWeekdayDay(active.date, today)}</p>
                            {[...active.values]
                                .sort((a, b) => SIDE_ORDER.indexOf(a.side) - SIDE_ORDER.indexOf(b.side))
                                .map((row) => (
                                    <p key={row.side || "one"} className={styles.tipRow}>
                                        {perSide && <span className={styles.tipKey} data-side={row.side} aria-hidden="true" />}
                                        <strong>{value(row.value)}</strong>
                                        {perSide && <span className={styles.tipSide}>{sideName(row.side)}</span>}
                                    </p>
                                ))}
                            <Link href={`/training/history/${active.sessionId}`} className={styles.tipLink}>
                                Open session
                            </Link>
                        </div>
                    )}
                </div>
            </div>

            <table className="sr-only">
                <caption>{metric.label}, one row per session</caption>
                <thead>
                    <tr>
                        <th scope="col">Date</th>
                        {perSide ? (
                            lines.map((row) => (
                                <th key={row.side} scope="col">
                                    {sideName(row.side)}
                                </th>
                            ))
                        ) : (
                            <th scope="col">{metric.label}</th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {stops.map((stop) => (
                        <tr key={stop.key}>
                            <th scope="row">{formatDay(stop.date, today)}</th>
                            {(perSide ? lines.map((row) => row.side) : [lines[0]?.side ?? ""]).map((side) => {
                                const cell = stop.values.find((row) => row.side === side)
                                return <td key={side || "one"}>{cell ? value(cell.value) : "—"}</td>
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
