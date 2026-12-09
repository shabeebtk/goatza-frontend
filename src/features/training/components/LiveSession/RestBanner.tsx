"use client"

/**
 * "Rest 0:45" with a thin bar and −15 / +15 / Skip, sticky at the bottom of
 * the live screen. Timestamp-based like every training clock. At 0: the end
 * cue, then "Rest over" for 3 s (the only thing announced: aria-live polite).
 * A rest that ran out while the app was hidden just goes, without a late cue.
 */

import { useEffect, useRef, useState } from "react"

import { cueEnd, unlockSounds, type CueSettings } from "../../sounds"
import { useLiveSessionStore } from "../../store/liveSession.store"
import { restRemainingMs, type LiveRest } from "../../store/liveSessionLogic"
import { formatClock } from "../../utils/format"
import styles from "./LiveSession.module.css"

const OVER_SHOWN_MS = 3000
const LATE_MS = 1500

export default function RestBanner({ rest, cues }: { rest: LiveRest; cues: CueSettings }) {
    const adjustRest = useLiveSessionStore((s) => s.adjustRest)
    const skipRest = useLiveSessionStore((s) => s.skipRest)
    const [now, setNow] = useState(() => Date.now())
    const [overUntil, setOverUntil] = useState<number | null>(null)
    const endedFor = useRef<number | null>(null)

    useEffect(() => {
        if (!rest) return
        let frame = 0
        let last = 0
        const loop = (time: number) => {
            // Four redraws a second is plenty for a seconds clock.
            if (time - last > 250) {
                last = time
                const t = Date.now()
                setNow(t)
                if (restRemainingMs(rest, t) <= 0 && endedFor.current !== rest.endsAt) {
                    endedFor.current = rest.endsAt
                    const visible = document.visibilityState === "visible"
                    if (visible && t - rest.endsAt < LATE_MS) {
                        cueEnd(cues, "Rest over")
                        setOverUntil(t + OVER_SHOWN_MS)
                    }
                    skipRest()
                    return
                }
            }
            frame = requestAnimationFrame(loop)
        }
        frame = requestAnimationFrame(loop)
        return () => cancelAnimationFrame(frame)
    }, [rest, cues, skipRest])

    useEffect(() => {
        if (overUntil == null) return
        const id = window.setTimeout(() => setOverUntil(null), Math.max(0, overUntil - Date.now()))
        return () => window.clearTimeout(id)
    }, [overUntil])

    const remaining = rest ? restRemainingMs(rest, now) : 0
    const showOver = !rest && overUntil != null

    return (
        <div className={styles.restSlot}>
            <p className={styles.srOnly} aria-live="polite">
                {showOver ? "Rest over" : ""}
            </p>
            {rest && (
                <div className={styles.rest}>
                    <div className={styles.restBar} aria-hidden="true">
                        <span style={{ transform: `scaleX(${rest.total ? remaining / (rest.total * 1000) : 0})` }} />
                    </div>
                    <div className={styles.restRow}>
                        <p className={styles.restClock}>
                            Rest <strong>{formatClock(Math.ceil(remaining / 1000))}</strong>
                        </p>
                        <div className={styles.restActions}>
                            <button
                                type="button"
                                className={styles.restBtn}
                                aria-label="15 seconds less rest"
                                onClick={() => {
                                    unlockSounds()
                                    adjustRest(-15)
                                }}
                            >
                                −15
                            </button>
                            <button
                                type="button"
                                className={styles.restBtn}
                                aria-label="15 seconds more rest"
                                onClick={() => {
                                    unlockSounds()
                                    adjustRest(15)
                                }}
                            >
                                +15
                            </button>
                            <button type="button" className={styles.restBtn} data-tone="primary" onClick={skipRest}>
                                Skip
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {showOver && (
                <div className={styles.rest} data-over="">
                    <p className={styles.restClock} aria-hidden="true">
                        <strong>Rest over</strong>
                    </p>
                </div>
            )}
        </div>
    )
}
