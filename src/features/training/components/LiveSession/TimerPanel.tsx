"use client"

/**
 * The timer for the next-up set, drawn in place over its card's table (not a
 * modal). Everything is computed from timestamps in the store:
 *
 *     remaining = duration − (now − startedAt − paused)
 *
 * and redrawn with requestAnimationFrame, so a reload or a locked screen comes
 * back to the right value. A countdown that ran out while the app was hidden
 * is settled when it comes back (filled, or asked), with no late beep.
 *
 * - countdown: a 3-2-1 lead-in, then the big number; Pause / Resume / Cancel.
 *   At 0 it fills `seconds`; then either the set is ticked or, for a measure
 *   that asks afterwards (count_in_time → count, rounds → rounds), `onAsk`.
 * - stopwatch: Start / Stop with hundredths; Stop fills seconds (2 dp) and ticks.
 */

import { useEffect, useRef, useState } from "react"
import { Icon } from "@iconify/react"

import { cancelCues, cueEnd, cueGo, cueTick, unlockSounds, type CueSettings } from "../../sounds"
import { useLiveSessionStore } from "../../store/liveSession.store"
import { timerElapsedMs, timerRemainingMs, type LiveTimer } from "../../store/liveSessionLogic"
import { formatClock } from "../../utils/format"
import styles from "./LiveSession.module.css"

/** A cue more than this late is skipped: the moment has passed. */
const LATE_MS = 1200

export default function TimerPanel({
    timer,
    cues,
    onFinished,
}: {
    timer: NonNullable<LiveTimer>
    cues: CueSettings
    /** The timer filled its field: tick the set, or ask for the rest. */
    onFinished: () => void
}) {
    const pauseTimer = useLiveSessionStore((s) => s.pauseTimer)
    const resumeTimer = useLiveSessionStore((s) => s.resumeTimer)
    const cancelTimer = useLiveSessionStore((s) => s.cancelTimer)
    const completeTimer = useLiveSessionStore((s) => s.completeTimer)

    const [now, setNow] = useState(() => Date.now())
    const lastCue = useRef<number | null>(null)
    const settled = useRef(false)
    const finishedRef = useRef(onFinished)
    useEffect(() => {
        finishedRef.current = onFinished
    }, [onFinished])

    const paused = timer.pausedAt != null
    const isCountdown = timer.kind === "countdown" && timer.durationMs != null

    // The frame loop: redraw, cue the lead-in, settle at 0.
    useEffect(() => {
        if (paused) return
        let frame = 0
        const loop = () => {
            const t = Date.now()
            setNow(t)
            const elapsed = timerElapsedMs(timer, t)
            const visible = document.visibilityState === "visible"

            if (elapsed < 0) {
                const n = Math.ceil(-elapsed / 1000)
                if (lastCue.current !== n) {
                    lastCue.current = n
                    if (visible) cueTick(n, cues)
                }
            } else if (lastCue.current !== null && lastCue.current > 0) {
                lastCue.current = 0
                if (visible && elapsed < LATE_MS) cueGo(cues)
            }

            if (isCountdown && !settled.current) {
                const remaining = timerRemainingMs(timer, t) ?? 0
                if (remaining <= 0) {
                    settled.current = true
                    const overshoot = elapsed - (timer.durationMs ?? 0)
                    if (visible && overshoot < LATE_MS) cueEnd(cues)
                    completeTimer()
                    finishedRef.current()
                    return
                }
            }
            frame = requestAnimationFrame(loop)
        }
        frame = requestAnimationFrame(loop)
        return () => cancelAnimationFrame(frame)
    }, [timer, paused, isCountdown, cues, completeTimer])

    const elapsed = timerElapsedMs(timer, now)
    const leadIn = elapsed < 0

    const stop = () => {
        unlockSounds()
        completeTimer(Math.round(Math.max(0, elapsed) / 10) / 100)
        onFinished()
    }

    const cancel = () => {
        cancelCues()
        cancelTimer()
    }

    let big: string
    let label: string
    if (leadIn) {
        big = String(Math.ceil(-elapsed / 1000))
        label = "Get ready"
    } else if (isCountdown) {
        big = formatClock(Math.ceil((timerRemainingMs(timer, now) ?? 0) / 1000))
        label = paused ? "Paused" : "Go"
    } else {
        big = formatClock(Math.max(0, elapsed) / 1000, { hundredths: true })
        label = paused ? "Paused" : "Running"
    }

    const progress = isCountdown && !leadIn ? Math.min(1, Math.max(0, elapsed / (timer.durationMs ?? 1))) : 0

    return (
        <div className={styles.timerPanel} role="timer" aria-label={`${label}: ${big}`}>
            <p className={styles.timerLabel}>{label}</p>
            <p className={styles.timerBig} data-lead={leadIn ? "" : undefined} aria-hidden="true">
                {big}
            </p>
            {isCountdown && (
                <div className={styles.timerBar} aria-hidden="true">
                    <span style={{ transform: `scaleX(${progress})` }} />
                </div>
            )}
            <div className={styles.timerActions}>
                {!isCountdown && !leadIn && (
                    <button type="button" className={styles.timerPrimary} onClick={stop}>
                        <Icon icon="mdi:stop" width={22} height={22} aria-hidden="true" />
                        Stop
                    </button>
                )}
                {isCountdown && (
                    <button
                        type="button"
                        className={styles.timerBtn}
                        onClick={() => {
                            unlockSounds()
                            if (paused) resumeTimer()
                            else pauseTimer()
                        }}
                    >
                        <Icon icon={paused ? "mdi:play" : "mdi:pause"} width={20} height={20} aria-hidden="true" />
                        {paused ? "Resume" : "Pause"}
                    </button>
                )}
                {!isCountdown && paused && (
                    <button type="button" className={styles.timerBtn} onClick={resumeTimer}>
                        <Icon icon="mdi:play" width={20} height={20} aria-hidden="true" />
                        Resume
                    </button>
                )}
                <button type="button" className={styles.timerBtn} data-tone="quiet" onClick={cancel}>
                    Cancel
                </button>
            </div>
        </div>
    )
}
