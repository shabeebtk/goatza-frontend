/**
 * A training session as a share image, drawn by Satori (next/og) in
 * /card/session/<id>. Satori-safe: flex only (every box with more than one
 * child says display: flex), inline SVG, no emoji, the three faces from
 * cardFonts. The brand is drawn the way ProfileCard draws it.
 *
 * Four designs (classic is free; pitch, bold and minimal are Pro, which the
 * route has already checked) and two formats: post 1080×1350, story
 * 1080×1920, which spreads the same blocks over the taller canvas.
 */

import { BODY, DISPLAY, GREEN, GoatzaMark, LABEL } from "@/features/profile/utils/shareCard/ProfileCard"
import { avatarDerivative } from "@/features/profile/utils/shareCard/media"

import type { Highlight, SessionCardData as CardPayload, Units } from "../types"
import { formatDuration, formatHighlight, formatPbValue, plural } from "./format"
import { formatDistance, formatNumber, formatWeight } from "./units"

export const CARD_DESIGNS = ["classic", "pitch", "bold", "minimal"] as const
export type CardDesign = (typeof CARD_DESIGNS)[number]
export type SessionCardFormat = "post" | "story"

/** The asked design when the API allows it, else classic (unknown words included). */
export const resolveDesign = (asked: string | null | undefined, allowed: readonly string[]): CardDesign => {
    const known = (CARD_DESIGNS as readonly string[]).includes(asked ?? "")
    return known && allowed.includes(asked as string) ? (asked as CardDesign) : "classic"
}

export const SESSION_CARD_SIZES: Record<SessionCardFormat, { width: number; height: number }> = {
    post: { width: 1080, height: 1350 },
    story: { width: 1080, height: 1920 },
}

type Palette = {
    background: string
    ink: string
    mute: string
    accent: string
    number: string
    rule: string
    well: string
    numberWeight: string
    lines: boolean
}

export const PALETTES: Record<CardDesign, Palette> = {
    classic: {
        background: "#F6F8F4",
        ink: "#0A0A0A",
        mute: "#5B6B60",
        accent: GREEN,
        number: "#0A0A0A",
        rule: "rgba(10,10,10,.10)",
        well: "#E3EBE4",
        numberWeight: DISPLAY,
        lines: false,
    },
    pitch: {
        background: "#0E3B24",
        ink: "#FFFFFF",
        mute: "rgba(255,255,255,.72)",
        accent: "#8CF0B9",
        number: "#FFFFFF",
        rule: "rgba(255,255,255,.16)",
        well: "rgba(255,255,255,.12)",
        numberWeight: DISPLAY,
        lines: true,
    },
    bold: {
        background: "#0A0A0A",
        ink: "#FFFFFF",
        mute: "#8A9A8E",
        accent: GREEN,
        number: GREEN,
        rule: "rgba(255,255,255,.10)",
        well: "#1C2A20",
        numberWeight: DISPLAY,
        lines: false,
    },
    minimal: {
        background: "#FFFFFF",
        ink: "#111111",
        mute: "#777777",
        accent: "#111111",
        number: "#111111",
        rule: "rgba(0,0,0,.12)",
        well: "#EEEEEE",
        numberWeight: BODY,
        lines: false,
    },
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Sat 6 Dec 2026" for "2026-12-06". */
export const cardDate = (localDate: string): string => {
    const [y, m, d] = localDate.split("-").map(Number)
    if (!y || !m || !d) return localDate
    const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
    return `${weekday} ${d} ${MONTHS[m - 1]} ${y}`
}

export const cardUnits = (card: Pick<CardPayload, "units">): Units => ({
    units_weight: card.units.weight === "lb" ? "lb" : "kg",
    units_distance: card.units.distance === "imperial" ? "imperial" : "metric",
})

/** The highlight as a big number and its label: "320" + "touches", "2.4 km" + "distance". */
export const cardHighlight = (
    highlight: Highlight | null | undefined,
    units: Units
): { value: string; label: string } | null => {
    if (!highlight) return null
    const { kind, value } = highlight
    switch (kind) {
        case "touches":
            return { value: formatNumber(value), label: plural(value, "touch", "touches") }
        case "reps_touches":
            return { value: formatNumber(value), label: "reps & touches" }
        case "on_target":
            return {
                value: highlight.of != null ? `${formatNumber(value)}/${formatNumber(highlight.of)}` : formatNumber(value),
                label: "on target",
            }
        case "reps":
            return { value: formatNumber(value), label: plural(value, "rep") }
        case "distance":
            return { value: formatDistance(value, units.units_distance), label: "distance" }
        case "volume":
            return { value: formatWeight(value, units.units_weight), label: "volume" }
        default:
            return { value: formatHighlight(highlight, units) ?? formatNumber(value), label: "highlight" }
    }
}

/** The big numbers: duration, the highlight, then sets (or exercises without a highlight). */
export const cardNumbers = (card: CardPayload): { value: string; label: string }[] => {
    const units = cardUnits(card)
    const numbers = [{ value: formatDuration(card.duration_seconds), label: "Time" }]
    const highlight = cardHighlight(card.stats.highlight, units)
    if (highlight) {
        numbers.push(highlight)
        numbers.push({ value: formatNumber(card.sets), label: plural(card.sets, "set") })
    } else {
        numbers.push({ value: formatNumber(card.sets), label: plural(card.sets, "set") })
        numbers.push({ value: formatNumber(card.exercises_count), label: plural(card.exercises_count, "exercise") })
    }
    return numbers
}

function Medal({ size, color }: { size: number; color: string }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size}>
            <path d="M7 2h4l1.5 4L11 9H8L6 5z" fill={color} opacity="0.7" />
            <path d="M17 2h-4l-1.5 4L13 9h3l2-4z" fill={color} opacity="0.7" />
            <circle cx="12" cy="15" r="6.5" fill={color} />
            <path d="M12 11.6l1.1 2.2 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3z" fill="#FFFFFF" />
        </svg>
    )
}

function Flame({ size, color }: { size: number; color: string }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size}>
            <path
                d="M12 2c.6 3.2-1.6 5-3.2 6.9C7.3 10.7 6 12.6 6 15a6 6 0 0 0 12 0c0-2.9-1.6-5-3-6.6.1 1.6-.5 2.9-1.6 3.6.4-3.4-.7-7.1-1.4-10z"
                fill={color}
            />
        </svg>
    )
}

export function PitchLines({ width, height, color }: { width: number; height: number; color: string }) {
    const cx = width / 2
    const cy = height / 2
    return (
        <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            style={{ position: "absolute", top: 0, left: 0 }}
        >
            <rect x={40} y={40} width={width - 80} height={height - 80} fill="none" stroke={color} strokeWidth={4} />
            <line x1={40} y1={cy} x2={width - 40} y2={cy} stroke={color} strokeWidth={4} />
            <circle cx={cx} cy={cy} r={150} fill="none" stroke={color} strokeWidth={4} />
            <rect x={cx - 220} y={40} width={440} height={180} fill="none" stroke={color} strokeWidth={4} />
            <rect x={cx - 220} y={height - 220} width={440} height={180} fill="none" stroke={color} strokeWidth={4} />
        </svg>
    )
}

export const initialsOf = (name: string, username: string) => {
    const words = (name || username).trim().split(/\s+/).filter(Boolean)
    return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "G").slice(0, 2)).toUpperCase()
}

export default function SessionCard({
    card,
    design,
    format,
}: {
    card: CardPayload
    design: CardDesign
    format: SessionCardFormat
}) {
    const { width, height } = SESSION_CARD_SIZES[format]
    const p = PALETTES[design]
    const units = cardUnits(card)
    const story = format === "story"
    const numbers = cardNumbers(card)
    const pbs = card.new_pbs.slice(0, 2)
    const avatar = avatarDerivative(card.user.photo_url)
    const thin = design === "minimal"
    const numberSize = design === "bold" ? (story ? 200 : 168) : story ? 156 : 132
    const goal = Math.max(1, Math.min(7, card.week.goal))

    return (
        <div
            style={{
                width,
                height,
                display: "flex",
                flexDirection: "column",
                position: "relative",
                background: p.background,
                color: p.ink,
                fontFamily: BODY,
                padding: story ? "120px 88px 110px" : "80px 80px 72px",
                justifyContent: "space-between",
                overflow: "hidden",
            }}
        >
            {p.lines && <PitchLines width={width} height={height} color="rgba(255,255,255,.07)" />}

            <div style={{ display: "flex", flexDirection: "column", gap: story ? 40 : 28 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <GoatzaMark size={story ? 64 : 56} />
                        <span style={{ fontFamily: DISPLAY, fontSize: story ? 52 : 46, letterSpacing: 7, color: p.ink }}>
                            GOATZA
                        </span>
                    </div>
                    <span style={{ fontFamily: LABEL, fontSize: story ? 32 : 28, color: p.mute, letterSpacing: 2 }}>
                        {cardDate(card.local_date).toUpperCase()}
                    </span>
                </div>
                <div style={{ display: "flex", height: 6, width: 120, background: p.accent }} />
                <span
                    style={{
                        fontFamily: thin ? BODY : DISPLAY,
                        fontSize: story ? 112 : 96,
                        lineHeight: 1,
                        color: p.ink,
                        letterSpacing: thin ? 0 : 2,
                    }}
                >
                    {card.name.length > 42 ? `${card.name.slice(0, 40)}…` : card.name}
                </span>
            </div>

            <div style={{ display: "flex", flexDirection: story ? "column" : "row", gap: story ? 48 : 40, flexWrap: "wrap" }}>
                {numbers.map((number) => (
                    <div key={number.label} style={{ display: "flex", flexDirection: "column", minWidth: 260 }}>
                        <span
                            style={{
                                fontFamily: p.numberWeight,
                                fontSize: numberSize,
                                lineHeight: 1,
                                color: p.number,
                            }}
                        >
                            {number.value}
                        </span>
                        <span
                            style={{
                                fontFamily: thin ? BODY : LABEL,
                                fontSize: story ? 34 : 30,
                                letterSpacing: 3,
                                color: p.mute,
                                marginTop: 8,
                            }}
                        >
                            {number.label.toUpperCase()}
                        </span>
                    </div>
                ))}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: story ? 28 : 20 }}>
                {pbs.map((pb, i) => (
                    <div key={`${pb.metric}-${i}`} style={{ display: "flex", alignItems: "center", gap: 18 }}>
                        <Medal size={story ? 52 : 44} color={design === "minimal" ? "#111111" : "#F5B301"} />
                        <span style={{ fontSize: story ? 38 : 34, color: p.ink }}>
                            {`New best · ${pb.exercise_name} · ${formatPbValue(pb, units)}`}
                        </span>
                    </div>
                ))}

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24 }}>
                    {card.streak_weeks >= 2 ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <Flame size={story ? 52 : 44} color={design === "minimal" ? "#111111" : "#FF7A1A"} />
                            <span style={{ fontFamily: LABEL, fontSize: story ? 38 : 34, color: p.ink }}>
                                {`${card.streak_weeks}-week streak`}
                            </span>
                        </div>
                    ) : (
                        <div style={{ display: "flex" }} />
                    )}
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <div style={{ display: "flex", gap: 10 }}>
                            {Array.from({ length: goal }, (_, i) => (
                                <div
                                    key={i}
                                    style={{
                                        display: "flex",
                                        width: 22,
                                        height: 22,
                                        borderRadius: 11,
                                        background: i < card.week.sessions ? p.accent : "transparent",
                                        border: `3px solid ${i < card.week.sessions ? p.accent : p.rule}`,
                                    }}
                                />
                            ))}
                        </div>
                        <span style={{ fontSize: story ? 30 : 26, color: p.mute }}>
                            {`${card.week.sessions} of ${card.week.goal} this week`}
                        </span>
                    </div>
                </div>

                <div style={{ display: "flex", height: 2, background: p.rule }} />

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                        {avatar ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                src={avatar}
                                width={story ? 96 : 84}
                                height={story ? 96 : 84}
                                style={{ borderRadius: 999, objectFit: "cover" }}
                                alt=""
                            />
                        ) : (
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    width: story ? 96 : 84,
                                    height: story ? 96 : 84,
                                    borderRadius: 999,
                                    background: p.well,
                                    color: p.ink,
                                    fontFamily: DISPLAY,
                                    fontSize: story ? 44 : 38,
                                }}
                            >
                                {initialsOf(card.user.name, card.user.username)}
                            </div>
                        )}
                        <div style={{ display: "flex", flexDirection: "column" }}>
                            <span style={{ fontSize: story ? 38 : 34, color: p.ink }}>{card.user.name || card.user.username}</span>
                            {card.user.username && (
                                <span style={{ fontSize: story ? 30 : 26, color: p.mute }}>{`@${card.user.username}`}</span>
                            )}
                        </div>
                    </div>
                    <span style={{ fontFamily: LABEL, fontSize: story ? 30 : 26, color: p.mute, letterSpacing: 2 }}>
                        goatza.com
                    </span>
                </div>
            </div>
        </div>
    )
}
