"use client"

/**
 * /training/history: everything trained, four ways.
 *
 * - Sessions: newest first, grouped by month, paged on the cursor. Free
 *   history is limited: what is older stays on the server, counted in
 *   `history_limit.hidden_count`, and the footer offers it with Pro.
 * - Calendar: one month, Monday first. A dot for a training day, a ball for a
 *   match day (both can show); tapping an active day says what was on it.
 * - Bests: every personal best per exercise, each opening the session it was
 *   set in (an older one opens the history lock there).
 * - Progress: sessions and minutes per week (WeeklyProgress).
 *
 * The tab is in `?tab=` (router.replace, no scroll), read from
 * window.location like the library's filters (no Suspense boundary needed).
 */

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"
import { BackHeader, Button } from "@/shared/components/ui"

import { useSessions, useTrainingBests, useTrainingCalendar } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import type { SessionItem, Units } from "../../types"
import { dayLabel, monthGrid, monthOf, monthTotals, shiftMonth } from "../../utils/calendar"
import {
    formatDay,
    formatDuration,
    formatHighlight,
    formatMonth,
    formatPB,
    formatWeekdayDay,
    plural,
} from "../../utils/format"
import { formatNumber } from "../../utils/units"
import { RetryState } from "../Controls/Controls"
import WeeklyProgress from "../WeeklyProgress/WeeklyProgress"
import styles from "./TrainingHistory.module.css"

export type HistoryTab = "sessions" | "calendar" | "bests" | "progress"

const TABS: { key: HistoryTab; label: string }[] = [
    { key: "sessions", label: "Sessions" },
    { key: "calendar", label: "Calendar" },
    { key: "bests", label: "Bests" },
    { key: "progress", label: "Progress" },
]

export const parseHistoryTab = (search: string): HistoryTab => {
    const tab = new URLSearchParams(search).get("tab")
    return tab === "calendar" || tab === "bests" || tab === "progress" ? tab : "sessions"
}

export default function TrainingHistory() {
    const router = useRouter()
    const [tab, setTab] = useState<HistoryTab>(() =>
        typeof window === "undefined" ? "sessions" : parseHistoryTab(window.location.search)
    )

    const choose = (next: HistoryTab) => {
        setTab(next)
        router.replace(next === "sessions" ? "/training/history" : `/training/history?tab=${next}`, { scroll: false })
    }

    return (
        <div className={styles.page}>
            <BackHeader title="History" fallback="/training" />
            <div className={styles.tabs} role="tablist" aria-label="History">
                {TABS.map((row) => (
                    <button
                        key={row.key}
                        id={`history-tab-${row.key}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === row.key}
                        aria-controls={`history-panel-${row.key}`}
                        className={styles.tab}
                        onClick={() => choose(row.key)}
                    >
                        {row.label}
                    </button>
                ))}
            </div>
            <div
                id={`history-panel-${tab}`}
                role="tabpanel"
                aria-labelledby={`history-tab-${tab}`}
                className={styles.panel}
            >
                {tab === "sessions" && <SessionsTab />}
                {tab === "calendar" && <CalendarTab />}
                {tab === "bests" && <BestsTab />}
                {tab === "progress" && <WeeklyProgress />}
            </div>
        </div>
    )
}

// ── Sessions ──────────────────────────────────────────────────

function HistoryRow({ session, today, units }: { session: SessionItem; today: string; units: Units }) {
    const highlight = formatHighlight(session.stats.highlight, units)
    const meta = [formatWeekdayDay(session.local_date, today), formatDuration(session.duration_seconds)]
    if (highlight) meta.push(highlight)
    return (
        <Link href={`/training/history/${session.id}`} className={styles.row}>
            <span className={styles.rowText}>
                <span className={styles.rowName}>{session.name}</span>
                <span className={styles.rowMeta}>{meta.join(" · ")}</span>
                {session.preview.length > 0 && (
                    <span className={styles.rowPreview}>
                        {session.preview.join(", ")}
                        {session.exercises_count > session.preview.length
                            ? ` +${session.exercises_count - session.preview.length}`
                            : ""}
                    </span>
                )}
            </span>
            {session.pb_count > 0 && (
                <span className={styles.pb}>
                    <Icon icon="mdi:trophy-outline" width={14} height={14} aria-hidden="true" />
                    {session.pb_count} new {plural(session.pb_count, "best")}
                </span>
            )}
            <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
        </Link>
    )
}

function SessionsTab() {
    const { units, today } = useTrainingUnits()
    const sessions = useSessions()
    const openUpgrade = useTrainingUpgrade()
    const sentinel = useLoadMoreSentinel({
        hasNextPage: Boolean(sessions.hasNextPage),
        isFetchingNextPage: sessions.isFetchingNextPage,
        isError: sessions.isFetchNextPageError,
        fetchNextPage: () => void sessions.fetchNextPage({ cancelRefetch: false }),
    })

    if (sessions.isPending) {
        return (
            <div className={styles.list} aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                    <div key={i} className={styles.skeleton} />
                ))}
            </div>
        )
    }
    if (sessions.isError && !sessions.data) {
        return <RetryState message="Couldn't load your sessions." onRetry={() => void sessions.refetch()} />
    }

    const seen = new Set<string>()
    const rows = sessions.data.pages
        .flatMap((page) => page.results)
        .filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)))
    const hidden = sessions.data.pages[0]?.history_limit.hidden_count ?? 0

    if (rows.length === 0 && hidden === 0) {
        return (
            <div className={styles.empty}>
                <Icon icon="mdi:arm-flex-outline" width={36} height={36} aria-hidden="true" />
                <p>No sessions yet.</p>
                <Button as="a" href="/training">
                    Start a session
                </Button>
            </div>
        )
    }

    const months: { month: string; rows: SessionItem[] }[] = []
    for (const row of rows) {
        const month = monthOf(row.local_date)
        const last = months[months.length - 1]
        if (last?.month === month) last.rows.push(row)
        else months.push({ month, rows: [row] })
    }

    return (
        <div className={styles.list}>
            {months.map((group) => (
                <section key={group.month} className={styles.monthGroup} aria-labelledby={`month-${group.month}`}>
                    <h2 id={`month-${group.month}`} className={styles.monthTitle}>
                        {formatMonth(group.month)}
                    </h2>
                    <ul className={styles.rows}>
                        {group.rows.map((row) => (
                            <li key={row.id}>
                                <HistoryRow session={row} today={today} units={units} />
                            </li>
                        ))}
                    </ul>
                </section>
            ))}

            {sessions.hasNextPage && <div ref={sentinel} className={styles.sentinel} aria-hidden="true" />}
            {sessions.isFetchNextPageError && (
                <RetryState message="Couldn't load more." onRetry={() => void sessions.fetchNextPage()} />
            )}

            {!sessions.hasNextPage && hidden > 0 && (
                <div className={styles.hiddenFooter}>
                    <Icon icon="mdi:lock-outline" width={18} height={18} aria-hidden="true" />
                    <p>
                        {formatNumber(hidden)} older {plural(hidden, "session")} {hidden === 1 ? "is" : "are"} kept safe.
                        See your full history with Pro.
                    </p>
                    <button type="button" className={styles.linkBtn} onClick={() => openUpgrade("history")}>
                        See plans
                    </button>
                </div>
            )}
        </div>
    )
}

// ── Calendar ──────────────────────────────────────────────────

const WEEKDAY_HEADS = [
    { short: "M", long: "Monday" },
    { short: "T", long: "Tuesday" },
    { short: "W", long: "Wednesday" },
    { short: "T", long: "Thursday" },
    { short: "F", long: "Friday" },
    { short: "S", long: "Saturday" },
    { short: "S", long: "Sunday" },
]

function CalendarTab() {
    const { today } = useTrainingUnits()
    // Months back from this one, so a zone that loads late moves nothing.
    const [offset, setOffset] = useState(0)
    const [picked, setPicked] = useState<string | null>(null)
    const month = shiftMonth(monthOf(today), -offset)
    const calendar = useTrainingCalendar(month)

    const byDate = new Map((calendar.data?.days ?? []).map((day) => [day.date, day]))
    const totals = monthTotals(calendar.data?.days ?? [])
    const pickedDay = picked ? byDate.get(picked) : undefined

    const move = (delta: number) => {
        setOffset((value) => Math.max(0, value + delta))
        setPicked(null)
    }

    return (
        <div className={styles.calendar}>
            <div className={styles.calHead}>
                <button type="button" className={styles.iconBtn} aria-label="Previous month" onClick={() => move(1)}>
                    <Icon icon="mdi:chevron-left" width={24} height={24} />
                </button>
                <h2 className={styles.calTitle} aria-live="polite">
                    {formatMonth(month)}
                </h2>
                <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Next month"
                    disabled={offset === 0}
                    onClick={() => move(-1)}
                >
                    <Icon icon="mdi:chevron-right" width={24} height={24} />
                </button>
            </div>

            {calendar.isError && !calendar.data ? (
                <RetryState message="Couldn't load this month." onRetry={() => void calendar.refetch()} />
            ) : (
                <>
                    <p className={styles.calTotals} aria-busy={calendar.isPending}>
                        {calendar.isPending
                            ? " "
                            : `${totals.sessions} ${plural(totals.sessions, "session")} · ${totals.matches} ${plural(totals.matches, "match", "matches")}`}
                    </p>
                    <table className={styles.grid}>
                        <thead>
                            <tr>
                                {WEEKDAY_HEADS.map((head) => (
                                    <th key={head.long} scope="col" abbr={head.long}>
                                        {head.short}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {monthGrid(month).map((week, index) => (
                                <tr key={index}>
                                    {week.map((date, cell) => {
                                        if (!date) return <td key={cell} />
                                        const day = byDate.get(date)
                                        const active = Boolean(day && (day.training > 0 || day.matches > 0))
                                        const label = `${formatWeekdayDay(date)}${active && day ? `, ${dayLabel(day)}` : ""}`
                                        const content = (
                                            <>
                                                <span className={styles.dayNum}>{Number(date.slice(8))}</span>
                                                <span className={styles.marks} aria-hidden="true">
                                                    {day && day.training > 0 && <span className={styles.dot} />}
                                                    {day && day.matches > 0 && (
                                                        <Icon icon="mdi:soccer" width={12} height={12} className={styles.ball} />
                                                    )}
                                                </span>
                                            </>
                                        )
                                        return (
                                            <td key={date}>
                                                {active ? (
                                                    <button
                                                        type="button"
                                                        className={styles.day}
                                                        data-today={date === today ? "" : undefined}
                                                        aria-pressed={picked === date}
                                                        aria-label={label}
                                                        onClick={() => setPicked(picked === date ? null : date)}
                                                    >
                                                        {content}
                                                    </button>
                                                ) : (
                                                    <span
                                                        className={styles.day}
                                                        data-idle=""
                                                        data-today={date === today ? "" : undefined}
                                                        aria-label={label}
                                                    >
                                                        {content}
                                                    </span>
                                                )}
                                            </td>
                                        )
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className={styles.popoverSlot} aria-live="polite">
                        {picked && pickedDay && (
                            <div className={styles.popover}>
                                <span className={styles.popoverDate}>{formatWeekdayDay(picked, today)}</span>
                                <span>{dayLabel(pickedDay)}</span>
                            </div>
                        )}
                    </div>

                    <div className={styles.legend}>
                        <span className={styles.legendItem}>
                            <span className={styles.dot} aria-hidden="true" /> Training
                        </span>
                        <span className={styles.legendItem}>
                            <Icon icon="mdi:soccer" width={14} height={14} className={styles.ball} aria-hidden="true" /> Match
                        </span>
                        <span className={styles.legendItem}>
                            <span className={styles.todayMark} aria-hidden="true" /> Today
                        </span>
                    </div>
                </>
            )}
        </div>
    )
}

// ── Bests ─────────────────────────────────────────────────────

function BestsTab() {
    const { units, today } = useTrainingUnits()
    const bests = useTrainingBests()

    if (bests.isPending) {
        return (
            <div className={styles.list} aria-busy="true">
                {[0, 1, 2].map((i) => (
                    <div key={i} className={styles.skeleton} />
                ))}
            </div>
        )
    }
    if (bests.isError && !bests.data) {
        return <RetryState message="Couldn't load your bests." onRetry={() => void bests.refetch()} />
    }
    const rows = bests.data.exercises.filter((row) => row.pbs.length > 0)
    if (rows.length === 0) {
        return (
            <div className={styles.empty}>
                <Icon icon="mdi:trophy-outline" width={36} height={36} aria-hidden="true" />
                <p>Your personal bests will show here after your first session.</p>
            </div>
        )
    }

    return (
        <ul className={styles.bests}>
            {rows.map((row) => (
                <li key={row.exercise.id} className={styles.bestCard}>
                    <div className={styles.bestHead}>
                        {row.exercise.thumb_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={row.exercise.thumb_url} alt="" className={styles.thumb} loading="lazy" decoding="async" width={44} height={44} />
                        ) : (
                            <span className={styles.thumb} data-empty="" aria-hidden="true">
                                <Icon icon="mdi:dumbbell" width={20} height={20} />
                            </span>
                        )}
                        <h2 className={styles.bestName}>{row.exercise.name}</h2>
                    </div>
                    <ul className={styles.pbList}>
                        {row.pbs.map((pb, index) => {
                            const body = (
                                <>
                                    <span className={styles.pbValue}>{formatPB(pb, units)}</span>
                                    {pb.achieved_on && <span className={styles.pbDate}>{formatDay(pb.achieved_on, today)}</span>}
                                </>
                            )
                            return (
                                <li key={`${pb.metric}-${pb.side}-${pb.bucket ?? ""}-${index}`}>
                                        {pb.session_id ? (
                                            <Link href={`/training/history/${pb.session_id}`} className={styles.pbRow}>
                                                {body}
                                                <Icon icon="mdi:chevron-right" width={18} height={18} className={styles.chevron} aria-hidden="true" />
                                            </Link>
                                        ) : (
                                            <span className={styles.pbRow}>{body}</span>
                                        )}
                                </li>
                            )
                        })}
                    </ul>
                </li>
            ))}
        </ul>
    )
}
