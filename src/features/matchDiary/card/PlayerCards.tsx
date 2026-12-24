/**
 * The player card, drawn by Satori (next/og) in /card/player, in five looks:
 * Ultimate (by tier), Goatza Black, Milestone, Scout sheet and Retro sticker.
 * Story is 1080×1920, post 1080×1350.
 *
 * Each look is a function of the payload and nothing else: no fetching, no
 * clock, no window. The route passes the site's origin for the QR codes and
 * the printed address, so a test can draw every look from a literal.
 *
 * SATORI RULES, because it fails silently:
 *   - flexbox only: a box with more than one child says display: flex;
 *   - no clip-path on boxes: an angled card is an absolutely placed <svg>
 *     polygon behind its content (SVG clipPath inside that svg is fine: the
 *     svg is drawn as an image);
 *   - no repeating gradients: stripes are a few rotated bars, the grid and the
 *     halftone are SVG patterns;
 *   - no <text> inside an svg: words are spans laid over it;
 *   - only Bebas Neue 400 (numbers and names), Oswald 500 (labels) and Outfit
 *     400 (sentences) are loaded, Latin only.
 *
 * NOTHING NULL IS PRINTED. A missing value drops its cell, its tile or its
 * line, never "null", "undefined" or a dash.
 */

import type { ReactNode } from "react"

import { BODY, DISPLAY, GoatzaMark, LABEL } from "@/features/profile/utils/shareCard/ProfileCard"
import { avatarDerivative } from "@/features/profile/utils/shareCard/media"
import { qrShape } from "@/features/profile/utils/shareCard/qr"
import { SESSION_CARD_SIZES } from "@/features/training/utils/SessionCard"

import {
    PLAYER_CARD_DESIGNS,
    type PlayerCardData,
    type PlayerCardDesign,
    type PlayerCardMilestone,
    type PlayerCardTier,
} from "../types"
import type { CardFormat } from "./matchCardImage"

export type PlayerLook = { design: PlayerCardDesign; format: CardFormat; mark?: boolean }

type Player = PlayerCardData["player"]
type Stat = { key: string; label: string; value: string; accent?: boolean }

const BRAND = "#00C96E"
const DEFAULT_ORIGIN = "https://goatza.com"

// ── Rules with no drawing in them (tested on their own) ───────

/**
 * The design to draw: the one asked for when the plan includes it, else
 * Ultimate (unknown words included). Milestone with no milestone to show is
 * Ultimate too.
 */
export function resolvePlayerDesign(
    asked: string | null | undefined,
    allowed: readonly string[],
    card?: Pick<PlayerCardData, "milestone">
): PlayerCardDesign {
    const known = (PLAYER_CARD_DESIGNS as readonly string[]).includes(asked ?? "")
    const design = known && allowed.includes(asked as string) ? (asked as PlayerCardDesign) : "ultimate"
    return design === "milestone" && card && !card.milestone ? "ultimate" : design
}

export type TierStyle = {
    /** The card's gradient, top to bottom (160°). */
    stops: string[]
    ink: string
    sub: string
    rim: string
    kit: string
    collar: string
}

export const TIER_STYLES: Record<PlayerCardTier, TierStyle> = {
    starter: {
        stops: ["#3a4440", "#1b2120"],
        ink: "#ffffff",
        sub: "#c3cec8",
        rim: "#8fa39a",
        kit: "#0d1311",
        collar: "#8fa39a",
    },
    bronze: {
        stops: ["#e9b48a", "#b9764a", "#7a4526"],
        ink: "#2a1408",
        sub: "#4d2812",
        rim: "#f6d2b4",
        kit: "#5a2f15",
        collar: "#f6d2b4",
    },
    silver: {
        stops: ["#f4f6f7", "#b9c2c8", "#7d8890"],
        ink: "#151a1e",
        sub: "#2f3940",
        rim: "#ffffff",
        kit: "#2f3940",
        collar: "#ffffff",
    },
    gold: {
        stops: ["#fbe7a6", "#dcb054", "#9c6f1f"],
        ink: "#2b1d05",
        sub: "#4a3208",
        rim: "#fff3cc",
        kit: "#3a2706",
        collar: "#fff3cc",
    },
    green: {
        stops: ["#0f3a24", "#07160d", "#020604"],
        ink: "#ffffff",
        sub: "#8fe7bd",
        rim: BRAND,
        kit: BRAND,
        collar: "#ffffff",
    },
}

/** A season with no matches has no tier; its card is drawn in Starter's colours. */
export const tierStyle = (tier: PlayerCardTier | null): TierStyle => TIER_STYLES[tier ?? "starter"]

export const thousands = (value: number): string =>
    String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

const count = (value: number, one: string, many: string) => (value === 1 ? one : many)

const kg = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1))

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function isoParts(iso: string): [number, number, number] | null {
    const [year, month, day] = iso.slice(0, 10).split("-").map(Number)
    if (!year || !month || !day || month > 12) return null
    return [year, month, day]
}

/** "2026-09-23" → "23 Sep"; "" for anything that is not a date. */
export function dayMonth(iso: string): string {
    const parts = isoParts(iso)
    return parts ? `${parts[2]} ${MONTHS[parts[1] - 1]}` : ""
}

/** "2026-10-04" → "4 Oct 2026". */
export function dayMonthYear(iso: string): string {
    const parts = isoParts(iso)
    return parts ? `${parts[2]} ${MONTHS[parts[1] - 1]} ${parts[0]}` : ""
}

/** "https://www.goatza.com" → "goatza.com": the address as it is printed. */
export function printedHost(origin: string): string {
    try {
        return new URL(origin).host.replace(/^www\./, "")
    } catch {
        return origin.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "")
    }
}

const profileTarget = (origin: string, username: string) =>
    `${origin}/profile/${encodeURIComponent(username)}?ref=card`
const cvTarget = (origin: string, username: string) => `${origin}/cv/${encodeURIComponent(username)}?ref=card`

const clip = (text: string, length: number) =>
    text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text

const displayName = (player: Player) => (player.name || player.username || "").trim()

/**
 * A name on two lines, split where the lines come out most even:
 * "Arjun Menon" → ["Arjun", "Menon"], "Muhammed Shabeer Abdulrahiman K" →
 * ["Muhammed Shabeer", "Abdulrahiman K"]. One word stays on the first line.
 */
export function nameLines(name: string): [string, string] {
    const words = name.trim().split(/\s+/).filter(Boolean)
    if (words.length <= 1) return [words[0] ?? "", ""]
    let best: [string, string] = [words[0], words.slice(1).join(" ")]
    for (let cut = 1; cut < words.length; cut++) {
        const pair: [string, string] = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")]
        if (Math.max(...pair.map((line) => line.length)) < Math.max(...best.map((line) => line.length))) best = pair
    }
    return best
}

/**
 * A font size that fits `text` in `width`: from `max` down to `min`. `em` is
 * the face's average letter width (Bebas Neue is narrow, about 0.44 of its
 * size with the card's tracking; Oswald capitals with tracking about 0.68).
 */
export function fitText(text: string, max: number, width: number, em = 0.44, min = Math.round(max * 0.45)) {
    const fit = Math.floor(width / (Math.max(text.length, 1) * em))
    return Math.max(min, Math.min(max, fit))
}

/** One line that fits: its size, and the text cut short with "…" when even the smallest size is too wide. */
export function fitLine(text: string, max: number, width: number, em = 0.44, min = Math.round(max * 0.45)) {
    const size = fitText(text, max, width, em, min)
    const room = Math.max(4, Math.floor(width / (em * size)))
    return { text: clip(text, room), size }
}

/**
 * A name as big as it can be: one line while it stays at least `oneLine` of
 * `max`, else two even lines (`nameLines`) at no more than `twoMax` of it,
 * one size for both. Lines that still don't fit are cut short.
 */
export function fitName(
    name: string,
    max: number,
    width: number,
    { em = 0.44, oneLine = 0.62, twoMax = 0.72, forceTwo = false } = {}
): { lines: string[]; size: number } {
    const [first, second] = nameLines(name)
    const single = Math.floor(width / (Math.max(name.length, 1) * em))
    if (!second || (!forceTwo && single >= max * oneLine)) {
        const line = fitLine(name, max, width, em)
        return { lines: [line.text], size: line.size }
    }
    const longest = Math.max(first.length, second.length)
    const size = Math.max(Math.round(max * 0.4), Math.min(Math.round(max * (forceTwo ? 1 : twoMax)), Math.floor(width / (longest * em))))
    const room = Math.max(4, Math.floor(width / (em * size)))
    return { lines: [clip(first, room), clip(second, room)], size }
}

/**
 * Ultimate's two stat rows. AVG goes without a rating. The bottom row's last
 * cell is the best thing the season has: CLEAN SHEETS for a keeper or a
 * defender who has some, else POTM when there is one, else HAT-TRICKS when
 * there is one, else POTM 0 so the row keeps its cell. Most players have no
 * POTM, and a showcase card that prints a 0 reads as a weakness.
 */
export function ultimateStatRows(card: PlayerCardData): Stat[][] {
    const { totals, rating, highlights, player } = card
    const top: Stat[] = [
        { key: "matches", label: "MATCHES", value: String(totals.matches) },
        { key: "goals", label: "GOALS", value: String(totals.goals) },
        { key: "assists", label: "ASSISTS", value: String(totals.assists) },
    ]
    const potm: Stat = { key: "potm", label: "POTM", value: String(highlights.player_of_match) }
    const last: Stat =
        player.keeps_clean_sheets && highlights.clean_sheets > 0
            ? { key: "clean_sheets", label: "CLEAN SHEETS", value: String(highlights.clean_sheets) }
            : highlights.player_of_match > 0
              ? potm
              : highlights.hat_tricks > 0
                ? { key: "hat_tricks", label: count(highlights.hat_tricks, "HAT-TRICK", "HAT-TRICKS"), value: String(highlights.hat_tricks) }
                : potm
    const bottom: (Stat | null)[] = [
        // 0 minutes over a season of matches means none were logged, not 0 played.
        totals.minutes > 0 ? { key: "minutes", label: "MINUTES", value: thousands(totals.minutes) } : null,
        rating.average !== null ? { key: "rating", label: "AVG RATING", value: rating.average.toFixed(1) } : null,
        last,
    ]
    return [top, bottom.filter((stat): stat is Stat => stat !== null)]
}

/** "GOLD · U19 · KOZHIKODE": only the parts it has. */
export function ultimateBottomLine(card: PlayerCardData): string {
    return [card.tier_label, card.player.age_group, card.player.city]
        .filter((part): part is string => Boolean(part))
        .map((part) => part.toUpperCase())
        .join(" · ")
}

/** Goatza Black's stat line: three of matches, goals, assists and the average, never the headline. */
export function blackStatLine(card: PlayerCardData): Stat[] {
    const { totals, rating, headline } = card
    const all: (Stat | null)[] = [
        { key: "matches", label: count(totals.matches, "MATCH", "MATCHES"), value: String(totals.matches) },
        { key: "goals", label: count(totals.goals, "GOAL", "GOALS"), value: String(totals.goals) },
        { key: "assists", label: count(totals.assists, "ASSIST", "ASSISTS"), value: String(totals.assists) },
        rating.average !== null ? { key: "rating", label: "AVG", value: rating.average.toFixed(1) } : null,
    ]
    return all.filter((stat): stat is Stat => stat !== null && stat.key !== headline.key).slice(0, 3)
}

/** The Scout sheet's detail tiles, the ones that exist (the club has its own). */
export function scoutDetails(player: Player): Stat[] {
    const tiles: (Stat | null)[] = [
        player.birth_year !== null ? { key: "born", label: "BORN", value: String(player.birth_year) } : null,
        player.height_cm !== null ? { key: "height", label: "HEIGHT", value: `${player.height_cm} cm` } : null,
        player.weight_kg !== null ? { key: "weight", label: "WEIGHT", value: `${kg(player.weight_kg)} kg` } : null,
        player.city ? { key: "city", label: "CITY", value: player.city } : null,
    ]
    return tiles.filter((tile): tile is Stat => tile !== null)
}

/** The Scout sheet's season tiles; empty for a season with no matches. */
export function scoutSeason(card: PlayerCardData): Stat[] {
    const { totals, rating } = card
    if (totals.matches === 0) return []
    const tiles: (Stat | null)[] = [
        { key: "matches", label: "MATCHES", value: String(totals.matches) },
        { key: "goals", label: "GOALS", value: String(totals.goals), accent: true },
        { key: "assists", label: "ASSISTS", value: String(totals.assists), accent: true },
        totals.minutes > 0 ? { key: "minutes", label: "MINUTES", value: thousands(totals.minutes) } : null,
        rating.average !== null ? { key: "rating", label: "AVG RATING", value: rating.average.toFixed(1) } : null,
        { key: "wdl", label: "W-D-L", value: `${totals.wins}-${totals.draws}-${totals.losses}` },
    ]
    return tiles.filter((tile): tile is Stat => tile !== null)
}

export type PitchZone = "gk" | "def" | "mid" | "att"

export const PITCH_ZONE_LABELS: Record<PitchZone, string> = {
    gk: "PENALTY AREA",
    def: "DEFENSIVE THIRD",
    mid: "MIDFIELD",
    att: "ATTACKING THIRD",
}

/**
 * Where on a football pitch the player plays, from the position. Null for
 * anything that is not a football position (cricket's Wicket Keeper
 * included): the Scout sheet then leaves the pitch out.
 */
export function pitchZone(player: Pick<Player, "position" | "position_short">): PitchZone | null {
    const short = (player.position_short ?? "").toUpperCase()
    const name = (player.position ?? "").toLowerCase()
    if (short === "GK" || name.includes("goalkeeper")) return "gk"
    if (short === "DEF" || /\b(defender|back)\b/.test(name)) return "def"
    if (short === "MID" || name.includes("midfield")) return "mid"
    if (["FWD", "ST", "STR", "CF", "LW", "RW"].includes(short) || /(forward|striker|wing|attack)/.test(name)) {
        return "att"
    }
    return null
}

/** "2007 · 176 CM · 68 KG", the known parts only. */
export function retroFacts(player: Player): string {
    return [
        player.birth_year !== null ? String(player.birth_year) : null,
        player.height_cm !== null ? `${player.height_cm} CM` : null,
        player.weight_kg !== null ? `${kg(player.weight_kg)} KG` : null,
    ]
        .filter(Boolean)
        .join(" · ")
}

/** The caps line under the Milestone card: the badge, or the match's competition. */
export function milestoneCaption(milestone: PlayerCardMilestone): string {
    if (milestone.kind === "badge" && milestone.badge) {
        return `BADGE EARNED · ${milestone.badge.name} · ${milestone.badge.tier}`.toUpperCase()
    }
    return (milestone.match?.competition_name ?? "").toUpperCase()
}

/** The two cells between the Milestone card's rules, for a match. */
export function milestoneCells(milestone: PlayerCardMilestone): Stat[] {
    const match = milestone.match
    if (!match) return []
    const lead: Stat | null =
        milestone.kind === "hat_trick"
            ? { key: "goals", label: count(match.goals, "GOAL", "GOALS"), value: String(match.goals) }
            : match.score_display
              ? { key: "score", label: "SCORE", value: match.score_display }
              : null
    const when = dayMonth(match.date)
    const date: Stat | null = when ? { key: "date", label: match.date.slice(0, 4), value: when.toUpperCase() } : null
    return [lead, date].filter((cell): cell is Stat => cell !== null)
}

// ── Shared pieces ─────────────────────────────────────────────

const label = (fontSize: number, color: string, em = 0.16) => ({
    fontFamily: LABEL,
    fontSize,
    color,
    letterSpacing: fontSize * em,
    lineHeight: 1.15,
})

const display = (fontSize: number, color: string, lineHeight = 0.92) => ({
    fontFamily: DISPLAY,
    fontSize,
    color,
    lineHeight,
    letterSpacing: fontSize * 0.02,
})

function Root({
    format,
    color,
    image,
    children,
}: {
    format: CardFormat
    color: string
    image?: string
    children: ReactNode
}) {
    const { width, height } = SESSION_CARD_SIZES[format]
    return (
        <div
            style={{
                width,
                height,
                display: "flex",
                flexDirection: "column",
                position: "relative",
                overflow: "hidden",
                backgroundColor: color,
                ...(image ? { backgroundImage: image } : {}),
                fontFamily: BODY,
                color: "#ffffff",
            }}
        >
            {children}
        </div>
    )
}

/** The mark and "GOATZA". */
function Brand({ size, ink }: { size: number; ink: string }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: Math.round(size * 0.22) }}>
            <GoatzaMark size={size} />
            <span style={{ ...display(Math.round(size * 0.82), ink, 1), letterSpacing: Math.round(size * 0.11) }}>
                GOATZA
            </span>
        </div>
    )
}

/** The header row: the mark at the left, a caps label at the right (or the mark alone, centred). */
function Header({
    story,
    ink,
    right,
    rightColor,
    centred = false,
}: {
    story: boolean
    ink: string
    right?: ReactNode
    rightColor?: string
    centred?: boolean
}) {
    return (
        <div
            style={{
                position: "absolute",
                top: story ? 70 : 52,
                left: 80,
                right: 80,
                display: "flex",
                alignItems: "center",
                justifyContent: centred ? "center" : "space-between",
            }}
        >
            <Brand size={story ? 62 : 54} ink={ink} />
            {!centred && right && <span style={label(story ? 32 : 28, rightColor ?? ink, 0.18)}>{right}</span>}
        </div>
    )
}

const SHIELD = "M22 1 L42 7 V24 C42 37 33 45 22 49 C11 45 2 37 2 24 V7 Z"

/** The club's shield with its initials. */
function Crest({ initials, width, fill = "#0a7a46", ink = "#ffffff" }: { initials: string; width: number; fill?: string; ink?: string }) {
    const height = Math.round((width * 50) / 44)
    // The shield is the box's background, not a floating <svg>: Satori clips a
    // floating svg to its box BEFORE a parent's transform, so on the tilted
    // Retro card the shield lost its left half. A background turns with its box.
    const shield = `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 50" width="${width}" height="${height}"><path d="${SHIELD}" fill="${fill}"/></svg>`
    )}`
    return (
        <div
            style={{
                display: "flex",
                width,
                minWidth: width,
                height,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                backgroundImage: `url("${shield}")`,
                backgroundSize: `${width}px ${height}px`,
                backgroundRepeat: "no-repeat",
            }}
        >
            {initials && (
                <span style={{ ...label(Math.round(width * (initials.length > 2 ? 0.3 : 0.36)), ink, 0.04), marginTop: -height * 0.06 }}>
                    {initials}
                </span>
            )}
        </div>
    )
}

/** India's tricolour; any other country its two letters in a pill; none, nothing. */
function Flag({ code, width, height, ink }: { code: string | null; width: number; height: number; ink: string }) {
    if (!code) return null
    if (code === "IN") {
        const band = height / 3
        const wheel = Math.round(band * 0.86)
        return (
            <div
                style={{
                    display: "flex",
                    flexDirection: "column",
                    width,
                    height,
                    borderRadius: Math.round(height * 0.1),
                    overflow: "hidden",
                    flexShrink: 0,
                    boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
                }}
            >
                <div style={{ display: "flex", height: band, backgroundColor: "#FF9933" }} />
                <div style={{ display: "flex", height: band, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
                    <svg viewBox="0 0 24 24" width={wheel} height={wheel}>
                        <circle cx="12" cy="12" r="10" fill="none" stroke="#000080" strokeWidth="2" />
                        <circle cx="12" cy="12" r="2" fill="#000080" />
                        <path
                            d="M12 2 V22 M2 12 H22 M4.9 4.9 L19.1 19.1 M19.1 4.9 L4.9 19.1"
                            stroke="#000080"
                            strokeWidth="1"
                        />
                    </svg>
                </div>
                <div style={{ display: "flex", height: band, backgroundColor: "#138808" }} />
            </div>
        )
    }
    return (
        <div
            style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                height: Math.round(height * 0.7),
                paddingLeft: Math.round(height * 0.3),
                paddingRight: Math.round(height * 0.3),
                borderRadius: 999,
                border: `3px solid ${ink}`,
                flexShrink: 0,
            }}
        >
            <span style={label(Math.round(height * 0.38), ink, 0.12)}>{code.slice(0, 2).toUpperCase()}</span>
        </div>
    )
}

/** A head-and-shoulders figure in the design's kit, for a player with no photo. */
function Silhouette({ width, height, kit, collar }: { width: number; height: number; kit: string; collar: string }) {
    return (
        <svg viewBox="0 0 220 260" width={width} height={height} preserveAspectRatio="xMidYMax meet">
            <rect x="96" y="126" width="28" height="48" rx="10" fill="#b27a55" />
            <path d="M28 260 C30 196 62 168 110 166 C158 168 190 196 192 260 Z" fill={kit} />
            <path d="M92 166 L110 196 L128 166" fill="none" stroke={collar} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <ellipse cx="110" cy="96" rx="38" ry="44" fill="#c9926c" />
            <path d="M72 94 C68 60 90 46 112 47 C136 48 154 62 148 96 C143 78 130 70 110 70 C92 70 78 78 72 94 Z" fill="#1d1410" />
        </svg>
    )
}

/** Opaque in the middle, transparent at the ends: a mask that fades a box out along one axis. */
const fadeMask = (direction: "to bottom" | "to right", start: number, end: number) =>
    `linear-gradient(${direction}, rgba(0,0,0,0) 0%, #000 ${start}%, #000 ${end}%, rgba(0,0,0,0) 100%)`

/**
 * The photo slot: the player's photo filling it (cover), or the silhouette
 * standing on its floor. With `fade` it melts into whatever is behind it: a
 * mask, not a colour laid over it, because the cards behind are gradients and
 * a flat fade colour shows as a box. A photo fades at all four edges (it is a
 * rectangle with its own background), the silhouette only at its feet.
 * (Nested masks don't work in Satori, hence one radial one for a photo.)
 *
 * `clip={false}` on a tilted card: Satori cuts at an `overflow: hidden` box as
 * it stood BEFORE the parent's tilt, so the photo loses its corners.
 */
function PlayerPhoto({
    url,
    width,
    height,
    kit,
    collar,
    fade = false,
    radius = 0,
    background,
    clip = true,
}: {
    url: string | null
    width: number
    height: number
    kit: string
    collar: string
    fade?: boolean
    radius?: number
    background?: string
    clip?: boolean
}) {
    // The route hands over a data URL (cardPhoto.ts); a plain URL still works.
    const src = url?.startsWith("data:image/") ? url : avatarDerivative(url)
    // One mask per photo: Satori draws only the innermost of nested masks.
    const mask = !fade
        ? {}
        : src
          ? { maskImage: "radial-gradient(ellipse at 50% 42%, #000 0%, #000 42%, rgba(0,0,0,0) 71%)" }
          : { maskImage: fadeMask("to bottom", 0, 74) }
    return (
        <div
            style={{
                display: "flex",
                position: "relative",
                width,
                height,
                ...(clip ? { overflow: "hidden" } : {}),
                borderRadius: radius,
                alignItems: "flex-end",
                justifyContent: "center",
                flexShrink: 0,
                ...(background ? { backgroundImage: background } : {}),
            }}
        >
            {/* Satori ignores a mask on the box that clips: the mask is on a box of its own. */}
            <div
                style={{
                    display: "flex",
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width,
                    height,
                    alignItems: "flex-end",
                    justifyContent: "center",
                    ...mask,
                }}
            >
                {src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} width={width} height={height} style={{ width, height, objectFit: "cover" }} alt="" />
                ) : (
                    <Silhouette width={Math.round(width * 0.94)} height={Math.round(height * 0.94)} kit={kit} collar={collar} />
                )}
            </div>
        </div>
    )
}

/** A QR code on a white tile; the tile's padding is the four-module quiet zone. */
function QrTile({ url, size, radius = 18 }: { url: string; size: number; radius?: number }) {
    const { d, size: modules } = qrShape(url)
    const symbol = Math.floor((size * modules) / (modules + 8))
    return (
        <div
            style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: size,
                height: size,
                borderRadius: radius,
                backgroundColor: "#ffffff",
                flexShrink: 0,
            }}
        >
            <svg viewBox={`0 0 ${modules} ${modules}`} width={symbol} height={symbol}>
                <path d={d} fill="#0A0A0A" shapeRendering="crispEdges" />
            </svg>
        </div>
    )
}

function Ball({ size, color }: { size: number; color: string }) {
    return (
        <svg viewBox="0 0 64 64" width={size} height={size}>
            <circle cx="32" cy="32" r="28" fill="none" stroke={color} strokeWidth="4" />
            <path d="M32 21 L42.5 28.6 L38.5 41 L25.5 41 L21.5 28.6 Z" fill={color} />
            <path
                d="M32 21 V6 M42.5 28.6 L56 24 M38.5 41 L47 53 M25.5 41 L17 53 M21.5 28.6 L8 24"
                stroke={color}
                strokeWidth="4"
                strokeLinecap="round"
            />
        </svg>
    )
}

function Star({ size, color }: { size: number; color: string }) {
    return (
        <svg viewBox="0 0 64 64" width={size} height={size}>
            <path d="M32 4 L40.2 22.7 L60.5 24.6 L45.2 38.1 L49.6 58 L32 47.6 L14.4 58 L18.8 38.1 L3.5 24.6 L23.8 22.7 Z" fill={color} />
        </svg>
    )
}

function Medal({ size, color }: { size: number; color: string }) {
    return (
        <svg viewBox="0 0 64 64" width={size} height={size}>
            <path d="M18 3 H29 L35 22 H24 Z" fill={color} fillOpacity="0.75" />
            <path d="M46 3 H35 L29 22 H40 Z" fill={color} />
            <circle cx="32" cy="41" r="19" fill="none" stroke={color} strokeWidth="4" />
            <path d="M32 30 L35 37 L42.5 37.6 L36.8 42.4 L38.6 49.8 L32 45.8 L25.4 49.8 L27.2 42.4 L21.5 37.6 L29 37 Z" fill={color} />
        </svg>
    )
}

/** Three balls for a hat-trick, a star for player of the match, a medal for a badge. */
function MilestoneIcons({ kind, size, color }: { kind: PlayerCardMilestone["kind"]; size: number; color: string }) {
    if (kind === "hat_trick") {
        return (
            <div style={{ display: "flex", gap: Math.round(size * 0.28) }}>
                <Ball size={size} color={color} />
                <Ball size={size} color={color} />
                <Ball size={size} color={color} />
            </div>
        )
    }
    if (kind === "potm") return <Star size={size} color={color} />
    return <Medal size={size} color={color} />
}

/**
 * A top-down football pitch with the player's zone lit: attacking upwards, or
 * attacking to the right when `landscape`. Drawn portrait and turned, so the
 * zones are written down once.
 */
function Pitch({ zone, width, landscape = false }: { zone: PitchZone; width: number; landscape?: boolean }) {
    const height = Math.round(landscape ? (width * 68) / 105 : (width * 105) / 68)
    const lit = { gk: [13.84, 88.5, 40.32, 16.5], def: [0, 70, 68, 35], mid: [0, 35, 68, 35], att: [0, 0, 68, 35] }[zone]
    const line = { fill: "none", stroke: "#ffffff", strokeOpacity: "0.55", strokeWidth: "0.7" }
    return (
        <svg viewBox={landscape ? "0 0 105 68" : "0 0 68 105"} width={width} height={height}>
            <g transform={landscape ? "translate(105 0) rotate(90)" : undefined}>
                <rect x={lit[0]} y={lit[1]} width={lit[2]} height={lit[3]} fill={BRAND} fillOpacity="0.5" />
                <rect x="1" y="1" width="66" height="103" {...line} />
                <path d="M1 52.5 H67" {...line} />
                <circle cx="34" cy="52.5" r="9.15" {...line} />
                <rect x="13.84" y="1" width="40.32" height="15.5" {...line} />
                <rect x="24.84" y="1" width="18.32" height="4.5" {...line} />
                <rect x="13.84" y="88.5" width="40.32" height="15.5" {...line} />
                <rect x="24.84" y="99.5" width="18.32" height="4.5" {...line} />
                <circle cx="34" cy="52.5" r="0.8" fill="#ffffff" fillOpacity="0.55" />
            </g>
        </svg>
    )
}

// ── 1. Ultimate ───────────────────────────────────────────────

/** The tiered card itself, drawn at any size from its 760×1248 plan. */
function UltimateFace({ card, width, height }: { card: PlayerCardData; width: number; height: number }) {
    const t = tierStyle(card.tier)
    const sx = width / 760
    const sy = height / 1248
    const s = Math.min(sx, sy)
    const cut = 68 * s
    const inset = 20 * s
    // The inner rim's chamfer, the same 45° cut moved `inset` inwards.
    const ic = cut + inset * (Math.SQRT2 - 1)
    const outer = `${cut},0 ${width},0 ${width},${height - cut} ${width - cut},${height} 0,${height} 0,${cut}`
    const inner = [
        `${ic},${inset}`,
        `${width - inset},${inset}`,
        `${width - inset},${height - ic}`,
        `${width - ic},${height - inset}`,
        `${inset},${height - inset}`,
        `${inset},${ic}`,
    ].join(" ")
    const { player, rating } = card
    const name = fitName(displayName(player).toUpperCase(), Math.round(92 * s), 680 * sx)
    const rows = ultimateStatRows(card)
    const bottom = ultimateBottomLine(card)
    const cellWidth = Math.round((660 * sx) / 3)

    return (
        <div style={{ display: "flex", position: "relative", width, height }}>
            <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ position: "absolute", top: 0, left: 0 }}>
                <defs>
                    {/* 160°, as CSS draws it: from the top, a little left, to the bottom, a little right. */}
                    <linearGradient id="tier" x1="0.33" y1="0.03" x2="0.67" y2="0.97">
                        {t.stops.map((colour, index) => (
                            <stop key={colour} offset={index / (t.stops.length - 1)} stopColor={colour} />
                        ))}
                    </linearGradient>
                    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
                        <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.2" />
                        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
                    </linearGradient>
                    <clipPath id="shape">
                        <polygon points={outer} />
                    </clipPath>
                </defs>
                <polygon points={outer} fill="url(#tier)" />
                <g clipPath="url(#shape)">
                    <rect
                        x={width * 0.1}
                        y={-height * 0.25}
                        width={width * 0.32}
                        height={height * 1.5}
                        fill="url(#sheen)"
                        transform={`rotate(28 ${width / 2} ${height / 2})`}
                    />
                </g>
                <polygon points={inner} fill="none" stroke={t.rim} strokeWidth={4 * s} />
            </svg>

            {/* The photo first: the rating column sits over its edge. */}
            <div style={{ display: "flex", position: "absolute", top: 44 * sy, left: width - 30 * sx - 480 * sx }}>
                <PlayerPhoto
                    url={player.photo_url}
                    width={Math.round(480 * sx)}
                    height={Math.round(592 * sy)}
                    kit={t.kit}
                    collar={t.collar}
                    fade
                />
            </div>

            <div
                style={{
                    position: "absolute",
                    top: 68 * sy,
                    left: 60 * sx,
                    width: 184 * sx,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                }}
            >
                {rating.number !== null ? (
                    <span style={display(Math.round(208 * s), t.ink, 0.82)}>{String(rating.number)}</span>
                ) : (
                    <span style={display(Math.round(120 * s), t.ink, 0.9)}>NEW</span>
                )}
                {player.position_short && (
                    <span style={{ ...display(Math.round(52 * s), t.ink, 1), letterSpacing: 3 * s }}>
                        {player.position_short}
                    </span>
                )}
                {(player.country_code || player.club) && (
                    <div style={{ display: "flex", width: 96 * s, height: 4 * s, backgroundColor: t.rim, marginTop: 18 * s, marginBottom: 24 * s }} />
                )}
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 22 * s }}>
                    <Flag code={player.country_code} width={Math.round(88 * s)} height={Math.round(60 * s)} ink={t.ink} />
                    {player.club && <Crest initials={player.club.initials} width={Math.round(88 * s)} />}
                </div>
            </div>

            <div
                style={{
                    position: "absolute",
                    top: (name.lines.length > 1 ? 654 : 672) * sy,
                    left: 40 * sx,
                    width: width - 80 * sx,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                }}
            >
                {name.lines.map((line, index) => (
                    <span key={index} style={display(name.size, t.ink, 0.98)}>
                        {line}
                    </span>
                ))}
                <div style={{ display: "flex", width: 560 * sx, height: 3 * s, backgroundColor: t.rim, marginTop: 8 * s }} />
            </div>

            <div
                style={{
                    position: "absolute",
                    top: 806 * sy,
                    left: 50 * sx,
                    width: 660 * sx,
                    display: "flex",
                    flexDirection: "column",
                    gap: 30 * sy,
                }}
            >
                {rows
                    .filter((row) => row.length > 0)
                    .map((row, index) => (
                        <div key={index} style={{ display: "flex", justifyContent: "center" }}>
                            {row.map((stat) => (
                                <div
                                    key={stat.key}
                                    style={{ display: "flex", flexDirection: "column", alignItems: "center", width: cellWidth }}
                                >
                                    <span style={display(Math.round(72 * s), t.ink, 1)}>{stat.value}</span>
                                    <span style={{ ...label(Math.round(24 * s), t.sub, 0.16), marginTop: 6 * s }}>{stat.label}</span>
                                </div>
                            ))}
                        </div>
                    ))}
            </div>

            {bottom && (
                <div
                    style={{
                        position: "absolute",
                        top: 1128 * sy,
                        left: 60 * sx,
                        width: width - 120 * sx,
                        display: "flex",
                        justifyContent: "center",
                    }}
                >
                    {/* In the rim colour: `sub` all but vanishes on the dark foot of Bronze and Gold. */}
                    <span style={label(Math.round(24 * s), t.rim, 0.2)}>{clip(bottom, 40)}</span>
                </div>
            )}
        </div>
    )
}

function UltimateBackdrop({ width, height }: { width: number; height: number }) {
    const beam = "linear-gradient(to bottom, rgba(255,255,255,0.16), rgba(255,255,255,0))"
    const line = { stroke: "#ffffff", strokeOpacity: "0.07", strokeWidth: "4", fill: "none" }
    return (
        <>
            <div
                style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width,
                    height,
                    backgroundImage:
                        "radial-gradient(circle at 50% 33%, rgba(0,201,110,0.42) 0%, rgba(0,201,110,0.1) 32%, rgba(0,201,110,0) 60%)",
                }}
            />
            <div style={{ position: "absolute", top: -160, left: 200, width: 210, height: height * 0.75, transform: "rotate(16deg)", backgroundImage: beam }} />
            <div style={{ position: "absolute", top: -160, left: width - 410, width: 210, height: height * 0.75, transform: "rotate(-16deg)", backgroundImage: beam }} />
            <svg
                viewBox={`0 0 ${width} 420`}
                width={width}
                height={420}
                style={{ position: "absolute", left: 0, top: height - 420 }}
            >
                <path d={`M60 0 V420 M${width - 60} 0 V420 M60 230 H${width - 60}`} {...line} />
                <circle cx={width / 2} cy="230" r="150" {...line} />
                <circle cx={width / 2} cy="230" r="8" fill="#ffffff" fillOpacity="0.07" />
            </svg>
        </>
    )
}

function Ultimate({ card, look, origin }: { card: PlayerCardData; look: PlayerLook; origin: string }) {
    const story = look.format === "story"
    const { width, height } = SESSION_CARD_SIZES[look.format]
    const { player, totals, highlights } = card
    const host = printedHost(origin)
    const handle = player.username ? `${host}/${player.username}` : null

    if (story) {
        return (
            <Root format="story" color="#050b07">
                <UltimateBackdrop width={width} height={height} />
                <Header story ink="#ffffff" right={`PLAYER CARD · ${card.season}`} rightColor="#9fe3c3" />
                <div style={{ display: "flex", position: "absolute", top: 176, left: 160 }}>
                    <UltimateFace card={card} width={760} height={1248} />
                </div>
                <div
                    style={{
                        position: "absolute",
                        top: 1468,
                        left: 0,
                        width,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 14,
                    }}
                >
                    <span style={{ ...display(68, "#ffffff", 1), letterSpacing: 5 }}>{`MY ${card.season} SEASON`}</span>
                    <span style={{ fontFamily: BODY, fontSize: 32, color: "#9fb3a6" }}>
                        {handle ? `Find me on Goatza · ${handle}` : "Find me on Goatza"}
                    </span>
                </div>
            </Root>
        )
    }

    const record = [
        { value: totals.wins, word: count(totals.wins, "win", "wins") },
        { value: totals.draws, word: count(totals.draws, "draw", "draws") },
        { value: totals.losses, word: count(totals.losses, "loss", "losses") },
    ]
    // With no POTM the face's last cell is the hat-tricks: they aren't said twice.
    const onFace = ultimateStatRows(card)[1].some((stat) => stat.key === "hat_tricks")
    const extras = [
        highlights.hat_tricks > 0 && !onFace
            ? { value: highlights.hat_tricks, word: count(highlights.hat_tricks, "hat-trick", "hat-tricks") }
            : null,
        card.badges_earned > 0
            ? { value: card.badges_earned, word: count(card.badges_earned, "badge earned", "badges earned") }
            : null,
    ].filter((line): line is { value: number; word: string } => line !== null)

    return (
        <Root format="post" color="#050b07">
            <UltimateBackdrop width={width} height={height} />
            <Header story={false} ink="#ffffff" right={`PLAYER CARD · ${card.season}`} rightColor="#9fe3c3" />
            <div style={{ display: "flex", position: "absolute", top: 196, left: 60 }}>
                <UltimateFace card={card} width={560} height={880} />
            </div>
            <div
                style={{
                    position: "absolute",
                    top: 220,
                    left: 652,
                    width: 372,
                    display: "flex",
                    flexDirection: "column",
                }}
            >
                <span style={display(104, "#ffffff", 0.9)}>{`MY ${card.season}`}</span>
                <span style={display(104, "#ffffff", 0.9)}>SEASON</span>
                <div style={{ display: "flex", width: 120, height: 10, backgroundColor: BRAND, marginTop: 26, marginBottom: 30 }} />
                {/* One line while it fits (the usual record does); a big record wraps between its parts. */}
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", columnGap: 8, rowGap: 6 }}>
                    {record.map((part, index) => (
                        <div key={part.word} style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
                            <span style={display(40, "#ffffff", 1)}>{String(part.value)}</span>
                            <span style={{ fontFamily: BODY, fontSize: 26, color: "#c9d6ce", paddingBottom: 4 }}>
                                {index < record.length - 1 ? `${part.word} ·` : part.word}
                            </span>
                        </div>
                    ))}
                </div>
                {extras.map((line) => (
                    <div key={line.word} style={{ display: "flex", alignItems: "flex-end", gap: 8, marginTop: 14 }}>
                        <span style={display(46, "#ffffff", 1)}>{String(line.value)}</span>
                        <span style={{ fontFamily: BODY, fontSize: 30, color: "#c9d6ce", paddingBottom: 4 }}>{line.word}</span>
                    </div>
                ))}
                {card.tier_label && (
                    <span style={{ ...label(34, BRAND, 0.18), marginTop: 30 }}>{card.tier_label.toUpperCase()}</span>
                )}
            </div>
            <div
                style={{
                    position: "absolute",
                    left: 60,
                    right: 60,
                    bottom: 64,
                    display: "flex",
                    justifyContent: player.username ? "space-between" : "flex-end",
                    alignItems: "center",
                }}
            >
                {player.username && <span style={label(30, "#ffffff", 0.08)}>{`@${player.username}`}</span>}
                <span style={label(30, "#9fb3a6", 0.12)}>{host}</span>
            </div>
        </Root>
    )
}

// ── 2. Goatza Black ───────────────────────────────────────────

function Black({ card, look, origin }: { card: PlayerCardData; look: PlayerLook; origin: string }) {
    const story = look.format === "story"
    const W = 920
    const H = story ? 1280 : 980
    const pad = story ? 52 : 44
    const { player, headline } = card
    const inner = W - pad * 2 - 8
    // Always two lines when there are two words: the look is a stacked name.
    const name = fitName(displayName(player).toUpperCase(), story ? 108 : 84, inner, { forceTwo: true })
    const pill = [player.position_short, player.age_group].filter(Boolean).join(" · ")
    const stats = blackStatLine(card)
    const line = { stroke: "#ffffff", strokeOpacity: "0.06", strokeWidth: "3", fill: "none" }
    const half = Math.round(H * 0.56)

    return (
        <Root format={look.format} color="#000000">
            <Header story={story} ink="#ffffff" right={`SEASON ${card.season}`} rightColor={BRAND} />
            <div
                style={{
                    position: "absolute",
                    // Story: lower, so the space above and below the card is even.
                    top: story ? 350 : 196,
                    left: 80,
                    width: W,
                    height: H,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    padding: pad,
                    borderRadius: 52,
                    border: `4px solid ${BRAND}`,
                    boxShadow: "0 0 80px rgba(0,201,110,0.35)",
                    backgroundImage: "linear-gradient(180deg, #0c1f14, #040a06)",
                    overflow: "hidden",
                }}
            >
                <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ position: "absolute", top: 0, left: 0 }}>
                    <path d={`M0 ${half} H${W}`} {...line} />
                    <circle cx={W / 2} cy={half} r="150" {...line} />
                    <rect x={W / 2 - 230} y="-4" width="460" height="200" {...line} />
                    <rect x={W / 2 - 110} y="-4" width="220" height="80" {...line} />
                </svg>
                <div
                    style={{
                        position: "absolute",
                        left: W - 250,
                        top: H - 620,
                        width: 120,
                        height: 1100,
                        backgroundColor: BRAND,
                        opacity: 0.9,
                        transform: "rotate(38deg)",
                    }}
                />
                <div
                    style={{
                        position: "absolute",
                        left: W - 90,
                        top: H - 560,
                        width: 70,
                        height: 1100,
                        backgroundColor: BRAND,
                        opacity: 0.35,
                        transform: "rotate(38deg)",
                    }}
                />

                <PlayerPhoto
                    url={player.photo_url}
                    width={story ? 550 : 460}
                    height={story ? 650 : 420}
                    kit={BRAND}
                    collar="#000000"
                    fade
                />

                <div style={{ display: "flex", alignItems: "flex-end", gap: 22, marginTop: story ? -110 : -84 }}>
                    <span style={display(story ? 240 : 200, BRAND, 0.82)}>{String(headline.value)}</span>
                    <span style={{ ...display(story ? 88 : 72, "#ffffff", 1), paddingBottom: story ? 18 : 14 }}>
                        {headline.label.toUpperCase()}
                    </span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: story ? 10 : 6 }}>
                    {name.lines.map((line, index) => (
                        <span key={index} style={display(name.size, "#ffffff", 0.92)}>
                            {line}
                        </span>
                    ))}
                </div>

                {stats.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: story ? 18 : 14 }}>
                        {stats.map((stat, index) => (
                            <div key={stat.key} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span style={label(story ? 30 : 28, "#ffffff", 0.06)}>{stat.value}</span>
                                <span style={label(story ? 30 : 28, "#c9d6ce", 0.12)}>
                                    {index < stats.length - 1 ? `${stat.label} ·` : stat.label}
                                </span>
                            </div>
                        ))}
                    </div>
                )}

                <div style={{ display: "flex", flex: 1 }} />

                <div style={{ display: "flex", width: inner, justifyContent: "space-between", alignItems: "flex-end" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={label(story ? 26 : 24, BRAND, 0.2)}>FIND ME ON GOATZA</span>
                        {player.username && (
                            <span style={display(story ? 56 : 48, "#ffffff", 1)}>{`@${clip(player.username, 20)}`}</span>
                        )}
                    </div>
                    {player.username && <QrTile url={profileTarget(origin, player.username)} size={story ? 148 : 128} />}
                </div>

                {/* Over the photo, so drawn last. */}
                <div
                    style={{
                        position: "absolute",
                        top: pad,
                        left: pad,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        gap: 16,
                    }}
                >
                    {pill && (
                        <div style={{ display: "flex", padding: "10px 24px", borderRadius: 999, backgroundColor: BRAND }}>
                            <span style={label(story ? 30 : 26, "#000000", 0.12)}>{pill.toUpperCase()}</span>
                        </div>
                    )}
                    {player.club && (
                        // A dark backing: the line sits over the top of the photo.
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 14,
                                padding: "8px 22px 8px 10px",
                                borderRadius: 999,
                                backgroundColor: "rgba(0,0,0,0.62)",
                            }}
                        >
                            <Crest initials={player.club.initials} width={story ? 56 : 48} fill="#ffffff" ink="#000000" />
                            <span style={label(story ? 28 : 24, "#ffffff", 0.08)}>{clip(player.club.name, 26)}</span>
                        </div>
                    )}
                </div>
            </div>
        </Root>
    )
}

// ── 3. Milestone ──────────────────────────────────────────────

/** Small sparkles on the backdrop: [x, y as a share of the height, radius, colour, opacity]. */
const SPARKLES: [number, number, number, string, number][] = [
    [96, 0.12, 5, BRAND, 0.8],
    [182, 0.31, 3, "#ffffff", 0.7],
    [64, 0.52, 4, "#ffffff", 0.5],
    [120, 0.78, 6, BRAND, 0.6],
    [230, 0.92, 3, "#ffffff", 0.6],
    [980, 0.1, 4, "#ffffff", 0.7],
    [1010, 0.27, 6, BRAND, 0.7],
    [930, 0.46, 3, "#ffffff", 0.6],
    [1020, 0.64, 5, BRAND, 0.5],
    [900, 0.86, 4, "#ffffff", 0.7],
    [540, 0.955, 3, BRAND, 0.6],
    [760, 0.07, 3, "#ffffff", 0.5],
]

function Milestone({ card, look, origin }: { card: PlayerCardData; look: PlayerLook; origin: string }) {
    const milestone = card.milestone
    if (!milestone) return <Ultimate card={card} look={look} origin={origin} />

    const story = look.format === "story"
    const { width, height } = SESSION_CARD_SIZES[look.format]
    const W = 780
    const H = story ? 1200 : 1000
    // Story: lower, so the space above and below the card is even. The caption
    // and the address under it follow `top`.
    const top = story ? 320 : 150
    const { player } = card
    const sheet = W - 12 - (story ? 96 : 88)
    const name = fitName(displayName(player).toUpperCase(), story ? 100 : 84, sheet)
    const meta = fitLine(
        [player.position_short, player.age_group, player.club?.name ?? null]
            .filter((part): part is string => Boolean(part))
            .join(" · ")
            .toUpperCase(),
        story ? 30 : 26,
        sheet,
        0.66,
        22
    )
    const cells = milestoneCells(milestone)
    const caption = milestoneCaption(milestone)
    const host = printedHost(origin)
    const opponent = milestone.match?.opponent_name ? fitLine(`VS ${milestone.match.opponent_name.toUpperCase()}`, story ? 60 : 52, sheet) : null
    // A name on two lines takes the room from the photo.
    const photoHeight = (story ? 510 : 390) - (name.lines.length > 1 ? 60 : 0)

    return (
        <Root format={look.format} color="#040806" image="radial-gradient(circle at 50% 42%, #0e2a1d 0%, #040806 72%)">
            {SPARKLES.map(([x, y, r, colour, opacity]) => (
                <div
                    key={`${x}-${y}`}
                    style={{
                        position: "absolute",
                        left: x,
                        top: Math.round(y * height),
                        width: r * 2,
                        height: r * 2,
                        borderRadius: 999,
                        backgroundColor: colour,
                        opacity,
                    }}
                />
            ))}
            <Header story={story} ink="#ffffff" centred />

            <div
                style={{
                    position: "absolute",
                    top,
                    left: (width - W) / 2,
                    width: W,
                    height: H,
                    display: "flex",
                    padding: 6,
                    borderRadius: 44,
                    backgroundImage: "linear-gradient(135deg, #b7ffde 0%, #00C96E 28%, #6be6ff 52%, #d9ff6b 76%, #00C96E 100%)",
                    boxShadow: "0 0 70px rgba(0,201,110,0.45)",
                }}
            >
                <div
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        position: "relative",
                        flex: 1,
                        borderRadius: 38,
                        overflow: "hidden",
                        padding: story ? "44px 48px" : "38px 44px",
                        backgroundImage: "linear-gradient(180deg, #0b3324 0%, #072018 55%, #041a1f 100%)",
                    }}
                >
                    {[40, 150, 250, 370, 470, 580, 690].map((x, index) => (
                        <div
                            key={x}
                            style={{
                                position: "absolute",
                                left: x,
                                top: -300,
                                width: index % 2 ? 40 : 70,
                                height: H + 600,
                                backgroundColor: "#ffffff",
                                opacity: index % 3 === 0 ? 0.05 : 0.035,
                                transform: "rotate(28deg)",
                            }}
                        />
                    ))}
                    <div
                        style={{
                            position: "absolute",
                            left: 120,
                            top: -300,
                            width: 200,
                            height: H + 600,
                            backgroundImage:
                                "linear-gradient(to right, rgba(255,255,255,0), rgba(255,255,255,0.1), rgba(255,255,255,0))",
                            transform: "rotate(28deg)",
                        }}
                    />

                    <div
                        style={{
                            display: "flex",
                            padding: "12px 34px",
                            borderRadius: 999,
                            backgroundImage: "linear-gradient(90deg, #b7ffde, #6be6ff, #d9ff6b)",
                        }}
                    >
                        <span style={label(story ? 32 : 28, "#06261a", 0.14)}>{clip(milestone.title.toUpperCase(), 28)}</span>
                    </div>

                    <div style={{ display: "flex", marginTop: story ? 26 : 20 }}>
                        <PlayerPhoto
                            url={player.photo_url}
                            width={430}
                            height={photoHeight}
                            kit="#13704a"
                            collar="#b7ffde"
                            fade
                        />
                    </div>

                    <div style={{ display: "flex", marginTop: story ? 14 : 10 }}>
                        <MilestoneIcons kind={milestone.kind} size={story ? 68 : 54} color="#ffffff" />
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: story ? 16 : 12 }}>
                        {name.lines.map((line, index) => (
                            <span key={index} style={display(name.size, "#ffffff", 0.92)}>
                                {line}
                            </span>
                        ))}
                    </div>
                    {meta.text && <span style={{ ...label(meta.size, "#b7ffde", 0.12), marginTop: 6 }}>{meta.text}</span>}

                    {milestone.kind === "badge" && milestone.badge ? (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: story ? 22 : 16, gap: 8 }}>
                            <span style={display(story ? 72 : 60, "#ffffff", 1)}>{`${milestone.badge.tier.toUpperCase()} TIER`}</span>
                            {dayMonthYear(milestone.date) && (
                                <span style={{ fontFamily: BODY, fontSize: story ? 34 : 30, color: "#b7ffde" }}>
                                    {`Earned ${dayMonthYear(milestone.date)}`}
                                </span>
                            )}
                        </div>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: sheet }}>
                            {opponent && (
                                <span style={{ ...display(opponent.size, "#ffffff", 1), marginTop: story ? 16 : 12 }}>{opponent.text}</span>
                            )}
                            {cells.length > 0 && (
                                <div
                                    style={{
                                        display: "flex",
                                        width: sheet,
                                        marginTop: story ? 16 : 12,
                                        paddingTop: story ? 14 : 10,
                                        paddingBottom: story ? 14 : 10,
                                        borderTop: "2px solid rgba(183,255,222,0.35)",
                                        borderBottom: "2px solid rgba(183,255,222,0.35)",
                                    }}
                                >
                                    {cells.map((cell) => (
                                        <div key={cell.key} style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center" }}>
                                            <span style={display(story ? 72 : 60, "#ffffff", 1)}>{cell.value}</span>
                                            <span style={{ ...label(story ? 24 : 22, "#8fe7bd", 0.16), marginTop: 4 }}>{cell.label}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <div
                style={{
                    position: "absolute",
                    top: top + H + (story ? 44 : 30),
                    left: 0,
                    width,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 12,
                }}
            >
                {caption && <span style={label(story ? 32 : 28, "#8fe7bd", 0.16)}>{clip(caption, 44)}</span>}
                {player.username && (
                    <span style={{ fontFamily: BODY, fontSize: story ? 32 : 28, color: "#9fb3a6" }}>
                        {`${host}/${player.username}`}
                    </span>
                )}
            </div>
        </Root>
    )
}

// ── 4. Scout sheet ────────────────────────────────────────────

const SCOUT_INK = "#0d1a12"
const SCOUT_MUTE = "#5b6b62"
const SCOUT_GREEN = "#0a7a46"

function Scout({ card, look, origin }: { card: PlayerCardData; look: PlayerLook; origin: string }) {
    const story = look.format === "story"
    const page = story ? 60 : 48
    const pad = story ? 48 : 36
    const inner = 1080 - page * 2 - pad * 2
    const gap = story ? 20 : 16
    const { player } = card
    const photoW = story ? 224 : 176
    const photoH = story ? 264 : 208
    const name = fitName(displayName(player).toUpperCase(), story ? 88 : 72, inner - photoW - 40)
    const zone = pitchZone(player)
    const panel = story ? 300 : 220
    const details = scoutDetails(player)
    // Four details go two by two (as on the Story); three or fewer fit on one row.
    const columns = story || details.length === 4 ? 2 : 3
    const rows = Math.ceil(details.length / columns) + (player.club ? 1 : 0)
    // The pitch stands beside the tiles while they are about as tall as it;
    // with fewer it lies across the sheet under them instead of beside a gap.
    const beside = zone !== null && rows >= 3
    const left = beside ? inner - panel - gap : inner
    const perRow = beside ? columns : Math.max(1, Math.min(details.length, 4))
    const tileWidth = Math.floor((left - gap * (perRow - 1)) / perRow)
    const crest = story ? 56 : 48
    const club = player.club ? fitLine(player.club.name, story ? 30 : 26, left - crest - 62, 0.55, 20) : null
    const season = scoutSeason(card)
    const seasonTile = Math.floor((inner - gap * 2) / 3)
    const host = printedHost(origin)
    const toCv = player.cv_public && player.username
    const target = player.username ? (toCv ? cvTarget(origin, player.username) : profileTarget(origin, player.username)) : null
    const footerUrl = player.username ? (toCv ? `${host}/cv/${player.username}` : `${host}/${player.username}`) : host

    return (
        <Root format={look.format} color="#e9efeb">
            <div
                style={{
                    display: "flex",
                    flexDirection: "column",
                    flex: 1,
                    gap: story ? 34 : 22,
                    // More room under a story: the app's reply bar covers its foot.
                    padding: story ? `64px ${page}px 150px` : `44px ${page}px`,
                }}
            >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingLeft: 20, paddingRight: 20 }}>
                    <Brand size={story ? 60 : 52} ink={SCOUT_INK} />
                    <span style={label(story ? 30 : 26, SCOUT_GREEN, 0.2)}>PLAYER PROFILE</span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: story ? 34 : 22 }}>

                    <div
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: story ? 34 : 22,
                            padding: pad,
                            borderRadius: 44,
                            backgroundColor: "#ffffff",
                            boxShadow: "0 24px 60px rgba(13,58,36,0.12)",
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", gap: story ? 32 : 26 }}>
                            <PlayerPhoto
                                url={player.photo_url}
                                width={photoW}
                                height={photoH}
                                kit="#0d3a24"
                                collar={BRAND}
                                radius={32}
                                background="linear-gradient(160deg, #dff5ea, #bfe8d4)"
                            />
                            <div style={{ display: "flex", flexDirection: "column", gap: story ? 12 : 8, width: inner - photoW - 32 }}>
                                <div style={{ display: "flex", flexDirection: "column" }}>
                                    {name.lines.map((line, index) => (
                                        <span key={index} style={display(name.size, SCOUT_INK, 0.9)}>
                                            {line}
                                        </span>
                                    ))}
                                </div>
                                {player.username && (
                                    <span style={{ fontFamily: BODY, fontSize: story ? 30 : 26, color: SCOUT_MUTE }}>{`@${player.username}`}</span>
                                )}
                                {(player.position || player.age_group) && (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 4 }}>
                                        {player.position && (
                                            <div style={{ display: "flex", padding: "8px 20px", borderRadius: 999, backgroundColor: SCOUT_INK }}>
                                                <span style={label(story ? 24 : 22, "#ffffff", 0.12)}>{player.position.toUpperCase()}</span>
                                            </div>
                                        )}
                                        {player.age_group && (
                                            <div style={{ display: "flex", padding: "8px 20px", borderRadius: 999, backgroundColor: "#dff5ea" }}>
                                                <span style={label(story ? 24 : 22, SCOUT_GREEN, 0.12)}>{player.age_group.toUpperCase()}</span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {(details.length > 0 || player.club || zone) && (
                            <div style={{ display: "flex", flexDirection: beside ? "row" : "column", gap }}>
                                {(details.length > 0 || player.club) && (
                                    <div style={{ display: "flex", flexWrap: "wrap", alignContent: "flex-start", gap, width: left }}>
                                        {details.map((tile) => (
                                            <div
                                                key={tile.key}
                                                style={{
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: 6,
                                                    width: tileWidth,
                                                    padding: story ? "18px 22px" : "14px 18px",
                                                    borderRadius: 24,
                                                    backgroundColor: "#f3f7f5",
                                                }}
                                            >
                                                <span style={label(22, SCOUT_MUTE, 0.16)}>{tile.label}</span>
                                                <span style={display(fitLine(tile.value, story ? 40 : 36, tileWidth - 44).size, SCOUT_INK, 1)}>
                                                    {fitLine(tile.value.toUpperCase(), story ? 40 : 36, tileWidth - 44).text}
                                                </span>
                                            </div>
                                        ))}
                                        {player.club && club && (
                                            <div
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: 18,
                                                    width: left,
                                                    padding: story ? "18px 22px" : "14px 18px",
                                                    borderRadius: 24,
                                                    backgroundColor: "#f3f7f5",
                                                }}
                                            >
                                                <Crest initials={player.club.initials} width={crest} />
                                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                                    <span style={label(22, SCOUT_MUTE, 0.16)}>CLUB</span>
                                                    <span style={label(club.size, SCOUT_INK, 0.04)}>{club.text}</span>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                                {zone && beside && (
                                    <div
                                        style={{
                                            display: "flex",
                                            flexDirection: "column",
                                            alignItems: "center",
                                            gap: 14,
                                            width: panel,
                                            padding: story ? 22 : 18,
                                            borderRadius: 28,
                                            backgroundColor: "#0d3a24",
                                        }}
                                    >
                                        <Pitch zone={zone} width={panel - (story ? 44 : 36)} />
                                        <span style={label(story ? 22 : 18, "#ffffff", story ? 0.18 : 0.12)}>{PITCH_ZONE_LABELS[zone]}</span>
                                    </div>
                                )}
                                {zone && !beside && (
                                    <div
                                        style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: story ? 36 : 28,
                                            width: inner,
                                            padding: story ? 24 : 18,
                                            borderRadius: 28,
                                            backgroundColor: "#0d3a24",
                                        }}
                                    >
                                        <Pitch zone={zone} width={story ? 380 : 300} landscape />
                                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                            <span style={label(22, "#8fe7bd", 0.18)}>PLAYS IN</span>
                                            <span style={display(story ? 56 : 46, "#ffffff", 1)}>{PITCH_ZONE_LABELS[zone]}</span>
                                            {player.position && (
                                                <span style={{ fontFamily: BODY, fontSize: story ? 28 : 24, color: "#c9d6ce" }}>
                                                    {player.position}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div style={{ display: "flex", flexDirection: "column", gap: story ? 18 : 14 }}>
                            <div style={{ display: "flex", alignItems: "flex-end", gap: 18 }}>
                                <span style={display(story ? 48 : 42, SCOUT_INK, 1)}>{`SEASON ${card.season}`}</span>
                                <span style={{ fontFamily: BODY, fontSize: story ? 24 : 22, color: SCOUT_MUTE, paddingBottom: 6 }}>
                                    From the match diary
                                </span>
                            </div>
                            {season.length === 0 ? (
                                <span style={{ fontFamily: BODY, fontSize: story ? 30 : 26, color: SCOUT_MUTE }}>No matches logged yet</span>
                            ) : (
                                <div style={{ display: "flex", flexWrap: "wrap", gap }}>
                                    {season.map((tile) => (
                                        <div
                                            key={tile.key}
                                            style={{
                                                display: "flex",
                                                flexDirection: "column",
                                                alignItems: "center",
                                                width: seasonTile,
                                                padding: story ? "16px 0" : "12px 0",
                                                borderRadius: 22,
                                                border: "3px solid #dbe6df",
                                            }}
                                        >
                                            <span style={display(story ? 64 : 52, tile.accent ? SCOUT_GREEN : SCOUT_INK, 1)}>{tile.value}</span>
                                            <span style={{ ...label(story ? 22 : 20, SCOUT_MUTE, 0.16), marginTop: 4 }}>{tile.label}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: story ? 28 : 22,
                            padding: story ? 28 : 20,
                            borderRadius: 36,
                            backgroundColor: "#0a0f0c",
                        }}
                    >
                        {target && <QrTile url={target} size={story ? 148 : 112} />}
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <span style={label(story ? 32 : 28, "#ffffff", 0.14)}>
                                {toCv ? "SCAN FOR MY FULL CV" : "SCAN FOR MY PROFILE"}
                            </span>
                            <span style={{ fontFamily: BODY, fontSize: story ? 28 : 24, color: "#9fe3c3" }}>{footerUrl}</span>
                        </div>
                    </div>
                </div>
            </div>
        </Root>
    )
}

// ── 5. Retro sticker ──────────────────────────────────────────

const CREAM = "#fbf7ec"
const ALBUM_GREEN = "#0b5a34"
const ALBUM_INK = "#1d1a14"

function Retro({ card, look, origin }: { card: PlayerCardData; look: PlayerLook; origin: string }) {
    const story = look.format === "story"
    const { width, height } = SESSION_CARD_SIZES[look.format]
    const { player, totals } = card
    const boxes: Stat[] =
        totals.matches > 0
            ? [
                  { key: "matches", label: count(totals.matches, "MATCH", "MATCHES"), value: String(totals.matches) },
                  { key: "goals", label: count(totals.goals, "GOAL", "GOALS"), value: String(totals.goals), accent: true },
                  { key: "assists", label: count(totals.assists, "ASSIST", "ASSISTS"), value: String(totals.assists), accent: true },
              ]
            : []
    const W = story ? 760 : 620
    const H = story ? 1120 : 900
    const left = story ? (width - W) / 2 : boxes.length > 0 ? 64 : (width - W) / 2
    const top = story ? 196 : 168
    const name = fitName(displayName(player).toUpperCase(), story ? 80 : 66, W - 96)
    const facts = retroFacts(player)
    const host = printedHost(origin)
    const band = story ? 120 : 100
    const peel = story ? 96 : 80
    const crest = story ? 56 : 48
    const bandText = story ? 30 : 26
    const ageSize = story ? 48 : 42
    // The club's name gets what is left of the band: its inside (the card's
    // 20 px padding and the band's 26 px, both sides), less the crest and its
    // gap, less the age group on the right (Bebas, about 0.44 of its size a
    // letter) and a gap before it. It shrinks to fit before it is cut short.
    const ageRoom = player.age_group ? Math.ceil(player.age_group.length * ageSize * 0.44) + 24 : 0
    const club = player.club
        ? fitLine(player.club.name.toUpperCase(), bandText, W - 40 - 52 - crest - 16 - ageRoom, 0.74, 18)
        : null
    // The picture hangs from the band and ends BEHIND the name bar, which is
    // drawn after it and is never lower than 68. So it fills the space whether
    // the name takes one line or two, and nothing has to clip it (see PlayerPhoto).
    const picture = H - 40 - band - 68
    // A background, not a floating <svg>, for the same reason as the Crest.
    // The page shows where the corner was, the flap folds over.
    const corner = `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${peel}" height="${peel}"><polygon points="100,0 100,100 0,100" fill="#efe4c9"/><polygon points="0,100 100,0 6,6" fill="#e6dbbf"/><path d="M0 100 L100 0" stroke="rgba(29,26,20,0.25)" stroke-width="2"/></svg>`
    )}`

    return (
        <Root format={look.format} color="#efe4c9">
            <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ position: "absolute", top: 0, left: 0 }}>
                <defs>
                    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
                        <path d="M48 0 H0 V48" fill="none" stroke="#c9b98f" strokeOpacity="0.45" strokeWidth="2" />
                    </pattern>
                </defs>
                <rect width={width} height={height} fill="url(#grid)" />
            </svg>

            <div
                style={{
                    position: "absolute",
                    top: story ? 68 : 50,
                    left: 70,
                    right: 70,
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "space-between",
                }}
            >
                <span style={{ ...display(story ? 60 : 54, ALBUM_GREEN, 1), letterSpacing: 3 }}>{`GOATZA ALBUM · ${card.season}`}</span>
                {player.city && <span style={{ ...label(story ? 30 : 26, "#7a6a45", 0.18), paddingBottom: 6 }}>{clip(player.city.toUpperCase(), 18)}</span>}
            </div>

            <div
                style={{
                    position: "absolute",
                    top,
                    left,
                    width: W,
                    height: H,
                    display: "flex",
                    flexDirection: "column",
                    padding: 20,
                    borderRadius: 36,
                    backgroundColor: CREAM,
                    boxShadow: "16px 20px 0 rgba(29,26,20,0.22)",
                    transform: "rotate(-2.5deg)",
                    overflow: "hidden",
                }}
            >
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        height: band,
                        paddingLeft: 26,
                        paddingRight: 26,
                        backgroundColor: ALBUM_GREEN,
                        borderTopLeftRadius: 22,
                        borderTopRightRadius: 22,
                    }}
                >
                    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                        {player.club && <Crest initials={player.club.initials} width={crest} fill={CREAM} ink={ALBUM_GREEN} />}
                        <span style={label(club ? club.size : bandText, CREAM, 0.12)}>
                            {club ? club.text : `MY ${card.season} SEASON`}
                        </span>
                    </div>
                    {player.age_group && <span style={display(ageSize, CREAM, 1)}>{player.age_group.toUpperCase()}</span>}
                </div>

                <div
                    style={{
                        display: "flex",
                        flex: 1,
                        position: "relative",
                        // A photo fills the picture from the top; the silhouette stands on the name bar.
                        alignItems: player.photo_url ? "flex-start" : "flex-end",
                        justifyContent: "center",
                        backgroundImage: "radial-gradient(circle at 50% 42%, #ffd88a 0%, #f0a94d 55%, #d9822b 100%)",
                    }}
                >
                    <svg viewBox={`0 0 ${W - 40} ${picture}`} width={W - 40} height={picture} style={{ position: "absolute", top: 0, left: 0 }}>
                        <defs>
                            <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
                                <circle cx="11" cy="11" r="4" fill="#ffffff" fillOpacity="0.35" />
                            </pattern>
                        </defs>
                        <rect width={W - 40} height={picture} fill="url(#dots)" />
                    </svg>
                    <PlayerPhoto
                        url={player.photo_url}
                        width={W - 40}
                        height={player.photo_url ? picture : story ? 760 : 600}
                        kit={ALBUM_GREEN}
                        collar={CREAM}
                        clip={false}
                    />
                </div>

                <div
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                        padding: story ? "22px 28px 26px" : "18px 24px 22px",
                        backgroundColor: ALBUM_INK,
                        borderBottomLeftRadius: 22,
                        borderBottomRightRadius: 22,
                    }}
                >
                    <div style={{ display: "flex", flexDirection: "column" }}>
                        {name.lines.map((line, index) => (
                            <span key={index} style={display(name.size, CREAM, 0.92)}>
                                {line}
                            </span>
                        ))}
                    </div>
                    {(player.position || facts) && (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingRight: peel * 0.6 }}>
                            <span style={label(story ? 26 : 22, "#e8dcc0", 0.14)}>{(player.position ?? "").toUpperCase()}</span>
                            {facts && <span style={label(story ? 26 : 22, "#e8dcc0", 0.1)}>{facts}</span>}
                        </div>
                    )}
                </div>

                {/* The peeled corner. */}
                <div
                    style={{
                        display: "flex",
                        position: "absolute",
                        right: 0,
                        bottom: 0,
                        width: peel,
                        height: peel,
                        backgroundImage: `url("${corner}")`,
                        backgroundSize: `${peel}px ${peel}px`,
                        backgroundRepeat: "no-repeat",
                    }}
                />
            </div>

            {boxes.length > 0 && (
                <div
                    style={{
                        position: "absolute",
                        display: "flex",
                        flexDirection: story ? "row" : "column",
                        justifyContent: "center",
                        gap: story ? 28 : 24,
                        ...(story
                            ? { top: top + H + 74, left: 0, width }
                            : { top: top + 70, left: 64 + W + 46, width: width - (64 + W + 46) - 56 }),
                    }}
                >
                    {boxes.map((box) => (
                        <div
                            key={box.key}
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                width: story ? 248 : "100%",
                                height: story ? 172 : 168,
                                borderRadius: 24,
                                border: `4px solid ${ALBUM_INK}`,
                                backgroundColor: CREAM,
                            }}
                        >
                            <span style={display(story ? 84 : 72, box.accent ? ALBUM_GREEN : ALBUM_INK, 1)}>{box.value}</span>
                            <span style={{ ...label(story ? 24 : 22, "#5c4f31", 0.16), marginTop: 4 }}>{box.label}</span>
                        </div>
                    ))}
                </div>
            )}

            <div style={{ position: "absolute", left: 0, width, bottom: story ? 150 : 56, display: "flex", justifyContent: "center" }}>
                <span style={{ fontFamily: BODY, fontSize: story ? 32 : 28, color: "#5c4f31" }}>
                    {player.username ? `Collect me on Goatza · ${host}/${player.username}` : "Collect me on Goatza"}
                </span>
            </div>
        </Root>
    )
}

// ── The switch ────────────────────────────────────────────────

/**
 * One player card, in the look and the shape asked for. `origin` is the site
 * the QR codes lead to and the address the card prints ("goatza.com/…").
 */
export function PlayerCard({
    card,
    look,
    origin = DEFAULT_ORIGIN,
}: {
    card: PlayerCardData
    look: PlayerLook
    origin?: string
}) {
    const base = origin.replace(/\/+$/, "") || DEFAULT_ORIGIN
    switch (look.design) {
        case "black":
            return <Black card={card} look={look} origin={base} />
        case "milestone":
            return <Milestone card={card} look={look} origin={base} />
        case "scout":
            return <Scout card={card} look={look} origin={base} />
        case "retro":
            return <Retro card={card} look={look} origin={base} />
        default:
            return <Ultimate card={card} look={look} origin={base} />
    }
}
