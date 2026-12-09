"use client"

import { useEffect, useState } from "react"

/**
 * The time, refreshed every `intervalMs` while `active`. Clocks are drawn
 * from timestamps (now − startedAt), so a missed tick never drifts them:
 * this only decides how often the screen redraws.
 */
export function useNow(intervalMs = 1000, active = true): number {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        if (!active) return
        const tick = () => setNow(Date.now())
        const id = window.setInterval(tick, intervalMs)
        // Back on screen: redraw at once rather than on the next tick.
        const onVisible = () => {
            if (document.visibilityState === "visible") tick()
        }
        document.addEventListener("visibilitychange", onVisible)
        return () => {
            window.clearInterval(id)
            document.removeEventListener("visibilitychange", onVisible)
        }
    }, [intervalMs, active])
    return now
}
