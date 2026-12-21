/**
 * The match and season share images, drawn by Satori (next/og) in /card/match
 * and /card/season. Satori rules: flex only (a box with more than one child says
 * display: flex), inline SVG, no emoji, the three faces from cardFonts.
 *
 * The four looks are the training card's palettes, so a player's cards are a
 * set. Post is 1080×1350, story 1080×1920.
 */

import type { ReactNode } from "react"

import { BODY, DISPLAY, GoatzaMark, LABEL } from "@/features/profile/utils/shareCard/ProfileCard"
import { avatarDerivative } from "@/features/profile/utils/shareCard/media"
import {
    PALETTES,
    PitchLines,
    SESSION_CARD_SIZES,
    cardDate,
    initialsOf,
    type CardDesign,
} from "@/features/training/utils/SessionCard"

import { HIGHLIGHT_LABELS, countOf } from "../matchDiaryMeta"
import type { MatchCardData, MatchRow, SeasonCardData } from "../types"
import type { CardFormat } from "./matchCardImage"

export type Look = { design: CardDesign; format: CardFormat; mark: boolean }

const clip = (text: string, length: number) =>
    text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text

/** The frame both cards share: brand and eyebrow on top, the player at the foot. */
function Frame({
    look,
    eyebrow,
    player,
    children,
}: {
    look: Look
    eyebrow: string
    player: MatchCardData["player"]
    children: ReactNode
}) {
    const { width, height } = SESSION_CARD_SIZES[look.format]
    const p = PALETTES[look.design]
    const story = look.format === "story"
    const avatar = avatarDerivative(player.photo_url)
    const name = player.name || player.username || ""
    const size = story ? 116 : 100

    return (
        <div
            style={{
                width,
                height,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                position: "relative",
                overflow: "hidden",
                padding: story ? "130px 80px 120px" : "76px 76px 70px",
                background: p.background,
                color: p.ink,
                fontFamily: BODY,
            }}
        >
            {p.lines && <PitchLines width={width} height={height} color="rgba(255,255,255,.07)" />}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <GoatzaMark size={story ? 64 : 56} />
                    <span style={{ fontFamily: DISPLAY, fontSize: story ? 52 : 46, letterSpacing: 7 }}>
                        GOATZA
                    </span>
                </div>
                <span style={{ fontFamily: LABEL, fontSize: story ? 34 : 30, color: p.mute, letterSpacing: 2 }}>
                    {eyebrow.toUpperCase()}
                </span>
            </div>

            {children}

            <div style={{ display: "flex", flexDirection: "column", gap: story ? 36 : 28 }}>
                <div style={{ display: "flex", height: 2, background: p.rule }} />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
                        {avatar ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                src={avatar}
                                width={size}
                                height={size}
                                style={{ borderRadius: 999, objectFit: "cover" }}
                                alt=""
                            />
                        ) : (
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    width: size,
                                    height: size,
                                    borderRadius: 999,
                                    background: p.well,
                                    fontFamily: DISPLAY,
                                    fontSize: size * 0.45,
                                }}
                            >
                                {initialsOf(name, player.username ?? "")}
                            </div>
                        )}
                        <div style={{ display: "flex", flexDirection: "column" }}>
                            <span style={{ fontSize: story ? 42 : 38 }}>{clip(name, 24)}</span>
                            {player.position && (
                                <span style={{ fontSize: story ? 32 : 28, color: p.mute }}>
                                    {player.position}
                                </span>
                            )}
                        </div>
                    </div>
                    {look.mark && (
                        <span style={{ fontFamily: LABEL, fontSize: story ? 30 : 26, color: p.mute, letterSpacing: 1 }}>
                            Made with Goatza
                        </span>
                    )}
                </div>
            </div>
        </div>
    )
}

/** Big numbers side by side: "2 GOALS", "1 ASSIST". */
function Numbers({ look, rows }: { look: Look; rows: { value: string; label: string }[] }) {
    const p = PALETTES[look.design]
    const story = look.format === "story"
    return (
        <div style={{ display: "flex", gap: story ? 72 : 60 }}>
            {rows.map((row) => (
                <div key={row.label} style={{ display: "flex", flexDirection: "column" }}>
                    <span style={{ fontFamily: p.numberWeight, fontSize: story ? 136 : 116, lineHeight: 1, color: p.number }}>
                        {row.value}
                    </span>
                    <span style={{ marginTop: 8, fontFamily: LABEL, fontSize: story ? 32 : 28, letterSpacing: 3, color: p.mute }}>
                        {row.label.toUpperCase()}
                    </span>
                </div>
            ))}
        </div>
    )
}

function Chips({ look, labels }: { look: Look; labels: string[] }) {
    const p = PALETTES[look.design]
    const story = look.format === "story"
    if (labels.length === 0) return null
    return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {labels.map((label) => (
                <span
                    key={label}
                    style={{
                        padding: story ? "14px 28px" : "12px 24px",
                        borderRadius: 999,
                        border: `3px solid ${p.accent}`,
                        fontFamily: LABEL,
                        fontSize: story ? 34 : 30,
                        color: p.ink,
                    }}
                >
                    {label}
                </span>
            ))}
        </div>
    )
}

const RESULT_WORDS: Record<MatchRow["result"], string> = { win: "Win", draw: "Draw", loss: "Loss", na: "" }

/** Goals and assists when there are any, then minutes and the rating. Three at most. */
const matchNumbers = (card: MatchCardData): { value: string; label: string }[] =>
    [
        card.goals > 0 && { value: String(card.goals), label: card.goals === 1 ? "goal" : "goals" },
        card.assists > 0 && { value: String(card.assists), label: card.assists === 1 ? "assist" : "assists" },
        card.self_rating !== null && { value: `${card.self_rating}/5`, label: "my rating" },
        card.minutes_played !== null && {
            value: String(card.minutes_played),
            label: card.minutes_played === 1 ? "minute" : "minutes",
        },
    ]
        .filter((row): row is { value: string; label: string } => Boolean(row))
        .slice(0, 3)

export function MatchCard({ card, look }: { card: MatchCardData; look: Look }) {
    const p = PALETTES[look.design]
    const story = look.format === "story"
    const thin = look.design === "minimal"
    const hasScore = card.team_score !== null && card.opponent_score !== null
    // Never the player's name: that is in the footer, and they are not the team.
    const team = clip(card.team || "My team", 26)
    const opponent = clip(card.opponent_name || "Opponent", 26)
    const pens =
        card.decided_on_penalties && card.team_penalties !== null && card.opponent_penalties !== null
            ? `${card.team_penalties}–${card.opponent_penalties} on penalties`
            : null
    const scoreSize = (look.design === "bold" ? 1.15 : 1) * (story ? 380 : 320)
    const where = [card.competition_name || card.match_type_label].filter(Boolean).join(" · ")

    const name = (text: string) => (
        <span
            style={{
                display: "flex",
                flex: 1,
                justifyContent: "center",
                textAlign: "center",
                fontFamily: LABEL,
                fontSize: text.length > 14 ? (story ? 42 : 38) : story ? 54 : 48,
                lineHeight: 1.15,
            }}
        >
            {text}
        </span>
    )

    return (
        <Frame look={look} eyebrow={cardDate(card.date)} player={card.player}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: story ? 28 : 18 }}>
                <span style={{ fontFamily: LABEL, fontSize: story ? 40 : 34, color: p.mute, letterSpacing: 2 }}>
                    {clip(where, 40).toUpperCase()}
                </span>
                {hasScore ? (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: story ? 36 : 30 }}>
                        <span style={{ fontFamily: thin ? BODY : DISPLAY, fontSize: scoreSize, lineHeight: 0.9, color: p.number }}>
                            {String(card.team_score)}
                        </span>
                        <div style={{ display: "flex", width: story ? 70 : 60, height: 14, background: p.accent }} />
                        <span style={{ fontFamily: thin ? BODY : DISPLAY, fontSize: scoreSize, lineHeight: 0.9, color: p.number }}>
                            {String(card.opponent_score)}
                        </span>
                    </div>
                ) : (
                    <span style={{ fontFamily: thin ? BODY : DISPLAY, fontSize: scoreSize * 0.6, lineHeight: 1, color: p.number }}>
                        {RESULT_WORDS[card.result] || "Match"}
                    </span>
                )}
                <div style={{ display: "flex", width: "100%", alignItems: "flex-start", gap: 32 }}>
                    {name(team)}
                    {name(opponent)}
                </div>
                {pens && <span style={{ fontSize: story ? 38 : 34, color: p.mute }}>{pens}</span>}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: story ? 44 : 32 }}>
                <Numbers look={look} rows={matchNumbers(card)} />
                <Chips
                    look={look}
                    labels={card.highlights.slice(0, 3).map((key) => HIGHLIGHT_LABELS[key])}
                />
            </div>
        </Frame>
    )
}

export function SeasonCard({ card, look }: { card: SeasonCardData; look: Look }) {
    const p = PALETTES[look.design]
    const story = look.format === "story"
    const thin = look.design === "minimal"
    const { totals, highlights, best_match: best } = card

    const bands = [
        { label: `${totals.wins} W`, count: totals.wins, color: p.accent },
        { label: `${totals.draws} D`, count: totals.draws, color: p.mute },
        { label: `${totals.losses} L`, count: totals.losses, color: "#E5484D" },
    ]
    const counts = [
        highlights.hat_tricks > 0 && countOf(highlights.hat_tricks, "hat-trick", "hat-tricks"),
        highlights.clean_sheets > 0 && countOf(highlights.clean_sheets, "clean sheet", "clean sheets"),
        highlights.player_of_match > 0 && `${highlights.player_of_match}× player of the match`,
    ].filter((label): label is string => Boolean(label))

    const bestLine = best && [
        best.opponent_name ? `vs ${clip(best.opponent_name, 22)}` : cardDate(best.date),
        best.score_display,
        best.goals > 0 && countOf(best.goals, "goal", "goals"),
        best.assists > 0 && countOf(best.assists, "assist", "assists"),
    ].filter(Boolean).join(" · ")

    const numbers = [
        { value: String(totals.matches), label: totals.matches === 1 ? "match" : "matches" },
        { value: String(totals.goals), label: totals.goals === 1 ? "goal" : "goals" },
        { value: String(totals.assists), label: totals.assists === 1 ? "assist" : "assists" },
    ]

    return (
        <Frame look={look} eyebrow="Season" player={card.player}>
            <div style={{ display: "flex", flexDirection: "column", gap: story ? 24 : 14 }}>
                <span style={{ fontFamily: thin ? BODY : DISPLAY, fontSize: story ? 340 : 270, lineHeight: 0.9, color: p.number }}>
                    {String(card.season)}
                </span>
                <div style={{ display: "flex", height: 10, width: 150, background: p.accent }} />
            </div>

            <Numbers look={look} rows={numbers} />

            <div style={{ display: "flex", flexDirection: "column", gap: story ? 40 : 28 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                    <div style={{ display: "flex", gap: 8, height: story ? 30 : 26 }}>
                        {bands
                            .filter((band) => band.count > 0)
                            .map((band) => (
                                <div
                                    key={band.label}
                                    style={{ display: "flex", flexGrow: band.count, flexBasis: 0, borderRadius: 999, background: band.color }}
                                />
                            ))}
                    </div>
                    <div style={{ display: "flex", gap: 36 }}>
                        {bands.map((band) => (
                            <span key={band.label} style={{ fontFamily: LABEL, fontSize: story ? 38 : 34 }}>
                                {band.label}
                            </span>
                        ))}
                    </div>
                </div>
                <Chips look={look} labels={counts} />
                {bestLine && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <span style={{ fontFamily: LABEL, fontSize: story ? 30 : 26, letterSpacing: 3, color: p.mute }}>
                            BEST MATCH
                        </span>
                        <span style={{ fontSize: story ? 42 : 36 }}>{bestLine}</span>
                    </div>
                )}
            </div>
        </Frame>
    )
}
