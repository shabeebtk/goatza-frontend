"use client"

/**
 * Which point (or bar) of a progress chart is being looked at, and how it got
 * there. One hook per group of charts that share an x axis (the weekly
 * overview's two charts move together).
 *
 * - A mouse hovering shows the nearest point; leaving hides it.
 * - A tap or click PINS the nearest point (its tooltip can then be used:
 *   "Open session"); tapping the same point again, tapping outside the group,
 *   or Escape closes it.
 * - The plot is focusable: ← / → move between points, Home / End jump to the
 *   ends; the point moved to is pinned. Focus leaving the group closes it.
 *
 * "Nearest" is by x only, over the whole height of the plot, so the target is
 * the column a point stands in, far wider than its 8px marker.
 *
 * The group's root element is the caller's ref, passed in rather than handed
 * back: an object carrying a ref can't be read during render.
 */

import {
    useCallback,
    useEffect,
    useState,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
    type RefObject,
} from "react"

export type ChartFocus = {
    /** The point shown, or null. Always < the current count. */
    active: number | null
    pinned: boolean
    /** Which chart of the group the tooltip belongs to. */
    source: string | null
    close: () => void
    /** Handlers for one chart's hit layer; `positions` are the points' x in percent, ascending. */
    handlers: (
        source: string,
        positions: number[]
    ) => {
        onPointerMove: (event: PointerEvent<HTMLElement>) => void
        onPointerLeave: (event: PointerEvent<HTMLElement>) => void
        onClick: (event: MouseEvent<HTMLElement>) => void
        onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
        onBlur: () => void
    }
}

/** The index whose x is nearest `percent` (positions ascending). */
export const nearestIndex = (positions: number[], percent: number): number => {
    let best = 0
    let distance = Infinity
    positions.forEach((x, index) => {
        const gap = Math.abs(x - percent)
        if (gap < distance) {
            best = index
            distance = gap
        }
    })
    return best
}

const percentAt = (element: HTMLElement, clientX: number): number | null => {
    const rect = element.getBoundingClientRect()
    if (!(rect.width > 0)) return null
    return ((clientX - rect.left) / rect.width) * 100
}

/** `rootRef` is the element around the group's charts: a tap outside it closes a pinned tooltip. */
export function useChartFocus(count: number, rootRef: RefObject<HTMLElement | null>): ChartFocus {
    const [state, setState] = useState<{ active: number | null; pinned: boolean; source: string | null }>({
        active: null,
        pinned: false,
        source: null,
    })
    const close = useCallback(() => setState({ active: null, pinned: false, source: null }), [])

    // A pinned tooltip closes on a tap anywhere outside the charts.
    useEffect(() => {
        if (!state.pinned) return
        const onDown = (event: globalThis.PointerEvent) => {
            const root = rootRef.current
            if (root && event.target instanceof Node && root.contains(event.target)) return
            close()
        }
        document.addEventListener("pointerdown", onDown)
        return () => document.removeEventListener("pointerdown", onDown)
    }, [state.pinned, close, rootRef])

    const handlers: ChartFocus["handlers"] = (source, positions) => ({
        onPointerMove: (event) => {
            if (event.pointerType !== "mouse" || state.pinned || positions.length === 0) return
            const percent = percentAt(event.currentTarget, event.clientX)
            if (percent === null) return
            const index = nearestIndex(positions, percent)
            if (index !== state.active || source !== state.source) setState({ active: index, pinned: false, source })
        },
        onPointerLeave: (event) => {
            if (event.pointerType !== "mouse" || state.pinned) return
            close()
        },
        onClick: (event) => {
            if (positions.length === 0) return
            const percent = percentAt(event.currentTarget, event.clientX)
            // No layout (a test, a hidden tab): the latest point.
            const index = percent === null ? positions.length - 1 : nearestIndex(positions, percent)
            if (state.pinned && state.active === index && state.source === source) {
                close()
                return
            }
            setState({ active: index, pinned: true, source })
        },
        onKeyDown: (event) => {
            if (positions.length === 0) return
            const last = positions.length - 1
            const current = state.source === source ? state.active : null
            let next: number | null = null
            if (event.key === "ArrowRight") next = current === null ? last : Math.min(last, current + 1)
            else if (event.key === "ArrowLeft") next = current === null ? last : Math.max(0, current - 1)
            else if (event.key === "Home") next = 0
            else if (event.key === "End") next = last
            else if (event.key === "Escape" && state.active !== null) {
                event.preventDefault()
                close()
                return
            }
            if (next === null) return
            event.preventDefault()
            setState({ active: next, pinned: true, source })
        },
        onBlur: () => {
            // Focus moving into the tooltip (its link) keeps it open; leaving the charts closes it.
            requestAnimationFrame(() => {
                const root = rootRef.current
                if (root && document.activeElement && root.contains(document.activeElement)) return
                close()
            })
        },
    })

    const active = state.active !== null && state.active < count ? state.active : null
    return { active, pinned: active !== null && state.pinned, source: active !== null ? state.source : null, close, handlers }
}
