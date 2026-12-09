"use client"

/**
 * This week and the activity streak, in one card: the home's rail, the
 * session-done screen, and the history page.
 *
 * ONE streak counts training and logged matches together: a week counts when
 * the player trained OR played a logged match. So the day cells show both: a
 * brand dot for training, a ball for a match.
 */

import { useEffect, useId, useRef, useState } from "react"
import { Icon } from "@iconify/react"

import type { Streak } from "../../types"
import styles from "./WeekStreakCard.module.css"

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"]
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

/** The sentence under the ring. Pure, so the tests pin every branch. */
export function streakCopy(streak: Pick<Streak, "current_weeks" | "longest_weeks" | "at_risk">): {
    text: string
    fire: boolean
    best: string | null
} {
    const n = streak.current_weeks
    if (streak.at_risk && n > 0) {
        return {
            text: `Train or log a match this week to keep your ${n}-week streak.`,
            fire: n >= 2,
            best: null,
        }
    }
    if (n <= 0) return { text: "Train or log a match to start a streak.", fire: false, best: null }
    if (n === 1) return { text: "1 active week. Keep it going next week.", fire: false, best: null }
    return {
        text: `${n}-week streak`,
        fire: true,
        best: streak.longest_weeks > n ? `Best ${streak.longest_weeks}` : null,
    }
}

export default function WeekStreakCard({
    streak,
    today,
    compact = false,
}: {
    streak: Streak
    /** "YYYY-MM-DD" in the training zone. */
    today: string
    compact?: boolean
}) {
    const { week } = streak
    const goal = Math.max(1, week.goal)
    const done = week.sessions
    const ratio = Math.min(1, done / goal)
    const copy = streakCopy(streak)

    const radius = 30
    const circumference = 2 * Math.PI * radius

    return (
        <section className={styles.card} data-compact={compact ? "" : undefined} aria-label="This week">
            <div className={styles.top}>
                <div
                    className={styles.ring}
                    role="img"
                    aria-label={`${done} of ${goal} ${goal === 1 ? "session" : "sessions"} this week`}
                >
                    <svg viewBox="0 0 72 72" width="72" height="72" aria-hidden="true">
                        <circle cx="36" cy="36" r={radius} className={styles.ringTrack} />
                        <circle
                            cx="36"
                            cy="36"
                            r={radius}
                            className={styles.ringFill}
                            strokeDasharray={circumference}
                            strokeDashoffset={circumference * (1 - ratio)}
                        />
                    </svg>
                    <span className={styles.ringText}>
                        <strong>
                            {done}/{goal}
                        </strong>
                        <span>this week</span>
                    </span>
                </div>

                <div className={styles.streak}>
                    <p className={styles.streakLine} data-risk={streak.at_risk && streak.current_weeks > 0 ? "" : undefined}>
                        {copy.fire && <Icon icon="mdi:fire" width={18} height={18} className={styles.fire} aria-hidden="true" />}
                        <span>{copy.text}</span>
                    </p>
                    {copy.best && <p className={styles.best}>{copy.best}</p>}
                </div>

                <StreakInfo />
            </div>

            <ol className={styles.days} aria-label="Days this week">
                {week.days.slice(0, 7).map((day, index) => {
                    const isToday = day.date === today
                    const future = day.date > today
                    const trained = day.training > 0
                    const played = day.matches > 0
                    const parts = [DAY_NAMES[index]]
                    if (trained) parts.push(`${day.training} ${day.training === 1 ? "session" : "sessions"}`)
                    if (played) parts.push(`${day.matches} ${day.matches === 1 ? "match" : "matches"}`)
                    if (!trained && !played) parts.push(future ? "to come" : "rest")
                    if (isToday) parts.push("today")
                    return (
                        <li
                            key={day.date}
                            className={styles.day}
                            data-today={isToday ? "" : undefined}
                            data-future={future ? "" : undefined}
                            aria-label={parts.join(", ")}
                        >
                            <span className={styles.dayLetter} aria-hidden="true">
                                {DAY_LETTERS[index]}
                            </span>
                            <span className={styles.dayMarks} aria-hidden="true">
                                {trained && <span className={styles.dot} />}
                                {played && <Icon icon="mdi:soccer" width={12} height={12} className={styles.ball} />}
                            </span>
                        </li>
                    )
                })}
            </ol>

            {!compact && (
                <p className={styles.legend} aria-hidden="true">
                    <span className={styles.legendItem}>
                        <span className={styles.dot} /> Training
                    </span>
                    <span className={styles.legendItem}>
                        <Icon icon="mdi:soccer" width={12} height={12} className={styles.ball} /> Match
                    </span>
                </p>
            )}
        </section>
    )
}

function StreakInfo() {
    const [open, setOpen] = useState(false)
    const id = useId()
    const ref = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (!open) return
        const onDown = (event: PointerEvent) => {
            if (!ref.current?.contains(event.target as Node)) setOpen(false)
        }
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false)
        }
        document.addEventListener("pointerdown", onDown)
        document.addEventListener("keydown", onKey)
        return () => {
            document.removeEventListener("pointerdown", onDown)
            document.removeEventListener("keydown", onKey)
        }
    }, [open])

    return (
        <div className={styles.info} ref={ref}>
            <button
                type="button"
                className={styles.infoBtn}
                aria-label="How the streak works"
                aria-expanded={open}
                aria-controls={id}
                onClick={() => setOpen((value) => !value)}
            >
                <Icon icon="mdi:information-outline" width={20} height={20} />
            </button>
            {open && (
                <p className={styles.popover} id={id} role="note">
                    A week counts when you train or play a logged match. Miss a whole week and the streak starts again.
                </p>
            )}
        </div>
    )
}
