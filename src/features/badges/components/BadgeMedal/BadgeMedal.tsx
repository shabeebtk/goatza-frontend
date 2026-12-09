"use client"

/**
 * One badge as a medal. Every surface that draws a badge uses this: the
 * /badges page and its sheet, the profile section, the Training home card,
 * the session-done card.
 *
 * - Earned: the badge's icon on a soft disc, ringed in its tier's colour
 *   (the --badge-* tokens in globals.css, both themes). Gold, the top tier,
 *   carries a small pip at the bottom.
 * - Not earned: the disc and icon muted, the ring a plain track, and the
 *   progress towards the first tier drawn on that track as an arc in
 *   --color-brand, from 12 o'clock, clockwise.
 *
 * It is ONE image to a screen reader: "{name}, {Tier}" or "{name}, not earned
 * yet, {percent}%". Colour is never the only signal: the caller always prints
 * the tier's word or "Not earned yet" beside it.
 *
 * `celebrate` scales the medal in from 0.6 with one shine sweep across the
 * ring, once, when it mounts (CSS only). With reduced motion it simply
 * appears.
 */

import { Icon } from "@iconify/react"

import { useMediaQuery } from "@/shared/hooks/useMediaQuery"

import { asTier, tierLabel } from "../../types"
import styles from "./BadgeMedal.module.css"

export type BadgeMedalSize = "sm" | "md" | "lg"

export const MEDAL_SIZES: Record<BadgeMedalSize, number> = { sm: 40, md: 64, lg: 112 }

const FALLBACK_ICON = "mdi:medal"

// Drawn on a 100 × 100 box: the ring (or, unearned, the track the arc runs
// on) and the disc inside it.
const RING_RADIUS = 45
export const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

/** 0..1, or 0 for anything that isn't a number. */
const clamp01 = (value: number | null | undefined): number =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0

/** The medal's accessible name. Pure, so the tests pin it. */
export function medalLabel(name: string, tier: string | null | undefined, progress?: number | null): string {
    if (tier) return `${name}, ${tierLabel(tier)}`
    return `${name}, not earned yet, ${Math.round(clamp01(progress) * 100)}%`
}

export default function BadgeMedal({
    icon,
    tier,
    name,
    size = "md",
    progress,
    celebrate = false,
    className,
}: {
    /** An Iconify name from the server ("mdi:run"); blank draws a medal. */
    icon: string
    /** The tier earned, or null for not earned. An unknown string draws as earned, uncoloured. */
    tier: string | null | undefined
    /** The badge's name, for the accessible label. */
    name: string
    size?: BadgeMedalSize
    /** 0..1 towards the first tier. Only drawn when not earned. */
    progress?: number | null
    celebrate?: boolean
    className?: string
}) {
    const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
    const earned = Boolean(tier)
    const known = asTier(tier)
    const px = MEDAL_SIZES[size]
    const ratio = clamp01(progress)
    const iconPx = Math.round(px * 0.46)
    const animate = celebrate && !reducedMotion

    return (
        <span
            className={[styles.medal, className].filter(Boolean).join(" ")}
            role="img"
            aria-label={medalLabel(name, tier, progress)}
            data-tier={earned ? known ?? "other" : "none"}
            data-size={size}
            data-celebrate={animate ? "" : undefined}
            style={{ width: px, height: px }}
        >
            <svg viewBox="0 0 100 100" width={px} height={px} aria-hidden="true" focusable="false">
                <circle cx="50" cy="50" r={RING_RADIUS} className={styles.ring} />
                {!earned && ratio > 0 && (
                    <circle
                        cx="50"
                        cy="50"
                        r={RING_RADIUS}
                        className={styles.arc}
                        strokeDasharray={RING_CIRCUMFERENCE}
                        strokeDashoffset={RING_CIRCUMFERENCE * (1 - ratio)}
                        data-testid="badge-arc"
                    />
                )}
            </svg>

            <span className={styles.icon} aria-hidden="true">
                <Icon icon={icon || FALLBACK_ICON} width={iconPx} height={iconPx} />
            </span>

            {known === "gold" && <span className={styles.pip} aria-hidden="true" data-testid="badge-pip" />}

            {animate && <span className={styles.shine} aria-hidden="true" data-testid="badge-shine" />}
        </span>
    )
}
