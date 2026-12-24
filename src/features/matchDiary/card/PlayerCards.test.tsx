/**
 * The player card's five looks, read from their markup (cardRoutes.test.tsx
 * draws them for real). What is pinned is what a card must never do: show a row
 * it has no number for, repeat itself, or wear the wrong tier's colours.
 */

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { qrShape } from "@/features/profile/utils/shareCard/qr"

import payloads from "../contract.payloads.json"
import {
    PLAYER_CARD_DESIGNS,
    PLAYER_CARD_TIERS,
    playerCardSchema,
    type PlayerCardData,
} from "../types"
import { makeEmptyPlayerCard, makePlayerCard } from "./cardTestData"
import {
    PlayerCard,
    TIER_STYLES,
    blackStatLine,
    resolvePlayerDesign,
    scoutDetails,
    ultimateBottomLine,
    ultimateStatRows,
    type PlayerLook,
} from "./PlayerCards"

const LOOKS: PlayerLook[] = PLAYER_CARD_DESIGNS.flatMap((design) =>
    (["post", "story"] as const).map((format) => ({ design, format, mark: true }))
)

const markup = (card: PlayerCardData, look: Partial<PlayerLook> = {}) =>
    renderToStaticMarkup(
        <PlayerCard card={card} look={{ design: "ultimate", format: "post", mark: true, ...look }} />
    )

/** The text of each element, in order. */
const words = (card: PlayerCardData, look: Partial<PlayerLook> = {}) =>
    markup(card, look)
        .split(/<[^>]+>/)
        .filter(Boolean)

// The shield every crest is drawn on (PlayerCards' SHIELD). It is the crest
// box's background picture, a data URL, so it sits in the markup encoded.
const SHIELD_START = "M22 1 L42 7 V24"
const CREST_PATH = encodeURIComponent(SHIELD_START)

describe("the payload", () => {
    it("parses what the server answered", () => {
        const card = playerCardSchema.parse(payloads.playerCard)
        expect(card.tier).toBe("gold")
        expect(card.rating.number).toBe(76)
        expect(card.milestones).toHaveLength(4)
        expect(card.milestone?.kind).toBe("badge")
    })

    it.each([
        ["a tier it doesn't know", { tier: "platinum" }],
        ["a headline with no key", { headline: { value: 3, label: "Goals" } }],
        ["a rating number as text", { rating: { average: 3.8, rated_matches: 14, number: "76" } }],
        ["no designs", { designs: undefined }],
        ["a milestone of another kind", { milestone: { ...payloads.playerCard.milestone, kind: "trophy" } }],
    ])("refuses %s", (_, broken) => {
        expect(playerCardSchema.safeParse({ ...payloads.playerCard, ...broken }).success).toBe(false)
    })

    it("refuses a player with no club field at all, but takes a null one", () => {
        const noClub = Object.fromEntries(
            Object.entries(payloads.playerCard.player).filter(([key]) => key !== "club")
        )
        expect(playerCardSchema.safeParse({ ...payloads.playerCard, player: noClub }).success).toBe(false)
        expect(
            playerCardSchema.safeParse({ ...payloads.playerCard, player: { ...noClub, club: null } }).success
        ).toBe(true)
    })
})

describe.each(LOOKS)("$design $format", (look) => {
    it("draws the example payload", () => {
        expect(() => markup(makePlayerCard(), look)).not.toThrow()
    })

    it("draws a season with nothing in it", () => {
        expect(() => markup(makeEmptyPlayerCard(), look)).not.toThrow()
    })

    it("draws a minor's limited card", () => {
        const card = makePlayerCard({
            player: {
                age_group: null,
                birth_year: null,
                height_cm: null,
                weight_kg: null,
                photo_url: null,
                club: null,
                city: null,
                country_code: null,
                position: null,
                position_short: null,
                is_limited_view: true,
                cv_public: false,
            },
        })
        const said = markup(card, look)
        expect(said).not.toContain("null")
        expect(said).not.toContain("undefined")
        expect(said).not.toContain("NaN")
    })

    it("never prints null or a dash for a missing number", () => {
        const said = words(makeEmptyPlayerCard({ player: { height_cm: null, city: null } }), look)
        expect(said.join(" ")).not.toMatch(/\bnull\b|\bundefined\b|—/)
    })
})

describe("rows with nothing in them are left out", () => {
    it("no height, no HEIGHT tile on the Scout sheet", () => {
        expect(words(makePlayerCard(), { design: "scout" })).toContain("HEIGHT")
        const card = makePlayerCard({ player: { height_cm: null } })
        expect(scoutDetails(card.player).map((tile) => tile.key)).not.toContain("height")
        expect(words(card, { design: "scout" })).not.toContain("HEIGHT")
    })

    it("no city, no city in Ultimate's bottom line", () => {
        expect(ultimateBottomLine(makePlayerCard())).toBe("GOLD · U19 · KOZHIKODE")
        const card = makePlayerCard({ player: { city: null } })
        expect(ultimateBottomLine(card)).toBe("GOLD · U19")
        expect(words(card)).toContain("GOLD · U19")
        expect(markup(card)).not.toContain("KOZHIKODE")
    })

    it("no club, no crest", () => {
        for (const design of PLAYER_CARD_DESIGNS) {
            const card = makePlayerCard({ player: { club: null } })
            expect(markup(card, { design })).not.toContain(CREST_PATH)
            expect(words(card, { design })).not.toContain("KFA")
        }
        expect(markup(makePlayerCard())).toContain(CREST_PATH)
    })

    it("no rating number, NEW", () => {
        expect(words(makePlayerCard())).toContain("76")
        const card = makePlayerCard({ rating: { average: 4.5, rated_matches: 2, number: null } })
        expect(words(card)).toContain("NEW")
        expect(words(card)).not.toContain("76")
    })

    it("no average, no AVG on Ultimate", () => {
        const card = makePlayerCard({ rating: { average: null, rated_matches: 0, number: null } })
        expect(ultimateStatRows(card)[1].map((stat) => stat.key)).not.toContain("rating")
        expect(words(card)).not.toContain("AVG RATING")
    })

    it("0 matches: the Scout sheet says so, and the Retro sticker has no stat boxes", () => {
        const empty = makeEmptyPlayerCard()
        expect(words(empty, { design: "scout" })).toContain("No matches logged yet")
        expect(words(makePlayerCard(), { design: "scout" })).not.toContain("No matches logged yet")

        const retro = words(empty, { design: "retro" })
        for (const box of ["MATCH", "MATCHES", "GOAL", "GOALS", "ASSIST", "ASSISTS"]) {
            expect(retro).not.toContain(box)
        }
        expect(words(makePlayerCard(), { design: "retro" })).toContain("GOALS")
    })
})

describe("the flag", () => {
    const TRICOLOUR = ["#FF9933", "#138808"]

    it("is India's tricolour for IN", () => {
        const said = markup(makePlayerCard({ player: { country_code: "IN" } }))
        for (const colour of TRICOLOUR) expect(said).toContain(colour)
    })

    it("is the code in a pill for anywhere else", () => {
        const card = makePlayerCard({ player: { country_code: "AE" } })
        expect(words(card)).toContain("AE")
        const said = markup(card)
        for (const colour of TRICOLOUR) expect(said).not.toContain(colour)
    })

    it("is nothing without a country", () => {
        const card = makePlayerCard({ player: { country_code: null } })
        const said = markup(card)
        for (const colour of TRICOLOUR) expect(said).not.toContain(colour)
    })
})

describe("Ultimate's colours", () => {
    it.each(PLAYER_CARD_TIERS)("%s is drawn in its own gradient", (tier) => {
        const said = markup(makePlayerCard({ tier }))
        for (const stop of TIER_STYLES[tier].stops) {
            expect(said).toContain(`stop-color="${stop}"`)
        }
        // And in nobody else's.
        for (const other of PLAYER_CARD_TIERS) {
            if (other === tier) continue
            const own = TIER_STYLES[other].stops.filter((stop) => !TIER_STYLES[tier].stops.includes(stop))
            for (const stop of own) expect(said).not.toContain(`stop-color="${stop}"`)
        }
    })

    it("a season with no tier wears Starter's", () => {
        const said = markup(makeEmptyPlayerCard())
        for (const stop of TIER_STYLES.starter.stops) {
            expect(said).toContain(`stop-color="${stop}"`)
        }
    })
})

describe("Goatza Black's stat line", () => {
    const HEADLINES = [
        { key: "goals", value: 14, label: "Goals" },
        { key: "assists", value: 11, label: "Assists" },
        { key: "clean_sheets", value: 6, label: "Clean sheets" },
        { key: "matches", value: 16, label: "Matches" },
    ] as const

    it.each(HEADLINES)("never repeats a $key headline", (headline) => {
        const line = blackStatLine(makePlayerCard({ headline }))
        expect(line.map((stat) => stat.key)).not.toContain(headline.key)
        expect(line).toHaveLength(3)
    })

    it("is three stats when there is no average to fill in", () => {
        const card = makePlayerCard({
            headline: { key: "goals", value: 14, label: "Goals" },
            rating: { average: null, rated_matches: 0, number: null },
        })
        expect(blackStatLine(card).map((stat) => stat.key)).toEqual(["matches", "assists"])
    })

    it("draws the headline once", () => {
        const said = words(makePlayerCard(), { design: "black" })
        // 14 goals is the headline; the line under it is matches, assists, the average.
        expect(said.filter((text) => text === "14")).toHaveLength(1)
        expect(said).toContain("16")
        expect(said).toContain("11")
        expect(said).toContain("3.8")
    })
})

describe("Ultimate's last stat cell", () => {
    const NONE = { hat_tricks: 0, clean_sheets: 0, player_of_match: 0, captain: 0, penalty_wins: 0 }
    const last = (card: PlayerCardData) => ultimateStatRows(card)[1].at(-1)

    it("is CLEAN SHEETS for a keeper or a defender who has some", () => {
        const card = makePlayerCard({
            player: { keeps_clean_sheets: true },
            highlights: { ...NONE, clean_sheets: 6, player_of_match: 2, hat_tricks: 1 },
        })
        expect(last(card)).toEqual({ key: "clean_sheets", label: "CLEAN SHEETS", value: "6" })
    })

    it("is POTM when there is one, even beside hat-tricks", () => {
        // A forward's clean sheets don't count, so they don't take the cell either.
        const card = makePlayerCard({ highlights: { ...NONE, clean_sheets: 4, player_of_match: 2, hat_tricks: 1 } })
        expect(last(card)).toEqual({ key: "potm", label: "POTM", value: "2" })
    })

    it.each([
        [1, "HAT-TRICK"],
        [3, "HAT-TRICKS"],
    ])("is the hat-tricks with no POTM (%i)", (hatTricks, label) => {
        const card = makePlayerCard({ highlights: { ...NONE, hat_tricks: hatTricks } })
        expect(last(card)).toEqual({ key: "hat_tricks", label, value: String(hatTricks) })
        const said = words(card, { format: "story" })
        expect(said).toContain(label)
        expect(said).not.toContain("POTM")
    })

    it("is POTM 0 when there is none of them, so the row keeps its cell", () => {
        const card = makePlayerCard({ highlights: NONE })
        expect(last(card)).toEqual({ key: "potm", label: "POTM", value: "0" })
        expect(ultimateStatRows(card)[1]).toHaveLength(3)
    })

    it("on the Post, hat-tricks on the face aren't said again beside it", () => {
        const beside = words(makePlayerCard({ highlights: { ...NONE, hat_tricks: 2, player_of_match: 1 } }))
        expect(beside).toContain("hat-tricks")
        expect(beside).not.toContain("HAT-TRICKS")

        const onFace = words(makePlayerCard({ highlights: { ...NONE, hat_tricks: 2 } }))
        expect(onFace).toContain("HAT-TRICKS")
        expect(onFace).not.toContain("hat-tricks")
    })
})

describe("the crest", () => {
    it.each(["ultimate", "black", "scout", "retro"] as const)(
        "is its box's background on %s, never a floating svg",
        (design) => {
            // A floating svg is clipped to its box before a parent's tilt, which
            // cut the Retro sticker's shield in half.
            const said = markup(makePlayerCard(), { design })
            expect(said).toContain(CREST_PATH)
            expect(said).not.toContain(`d="${SHIELD_START}`)
        }
    )
})

describe("the Retro sticker's picture", () => {
    const PHOTO = "data:image/jpeg;base64,AAAA"

    it.each(["post", "story"] as const)("nothing in the tilted card clips the photo (%s)", (format) => {
        const said = markup(makePlayerCard({ player: { photo_url: PHOTO } }), { design: "retro", format })
        const card = said.slice(said.indexOf("rotate(-2.5deg)"), said.indexOf(PHOTO))
        // The card's own clip, and no other between it and the photo.
        expect(card.match(/overflow:hidden/g)).toHaveLength(1)
    })

    it("fills the space from the band down to behind the name", () => {
        const photo = (format: "post" | "story") =>
            Number(
                markup(makePlayerCard({ player: { photo_url: PHOTO } }), { design: "retro", format }).match(
                    /<img[^>]*height="(\d+)"/
                )?.[1]
            )
        expect(photo("post")).toBe(900 - 40 - 100 - 68)
        expect(photo("story")).toBe(1120 - 40 - 120 - 68)
    })
})

describe("the Retro sticker's club name", () => {
    it.each(["post", "story"] as const)("is whole when a smaller size fits it (%s)", (format) => {
        expect(words(makePlayerCard(), { design: "retro", format })).toContain("KOZHIKODE FOOTBALL ACADEMY")
    })

    it("is cut short only when even the smallest size is too wide", () => {
        const name = "Kozhikode District Football Association Junior Academy"
        const said = words(makePlayerCard({ player: { club: { name, initials: "KDF" } } }), { design: "retro" })
        const line = said.find((text) => text.startsWith("KOZHIKODE DISTRICT"))
        expect(line?.endsWith("…")).toBe(true)
    })
})

describe("the Scout sheet's detail tiles", () => {
    /** Each detail tile's width, in the order drawn. */
    const tileWidths = (html: string) =>
        [...html.matchAll(/width:(\d+)px;[^"]*"><span[^>]*>(?:BORN|HEIGHT|WEIGHT|CITY)<\/span>/g)].map((match) =>
            Number(match[1])
        )

    it.each([
        // 1080 less the page and the sheet's padding (both sides), less the pitch
        // and a gap, is the tiles' width; two of them a row, one gap between.
        ["post", Math.floor((1080 - 96 - 72 - 220 - 16 - 16) / 2)],
        ["story", Math.floor((1080 - 120 - 96 - 300 - 20 - 20) / 2)],
    ] as const)("four go two by two (%s)", (format, width) => {
        expect(tileWidths(markup(makePlayerCard(), { design: "scout", format }))).toEqual([width, width, width, width])
    })

    it("three go on one row across the Post", () => {
        const widths = tileWidths(markup(makePlayerCard({ player: { city: null } }), { design: "scout" }))
        expect(widths).toEqual(Array(3).fill(Math.floor((1080 - 96 - 72 - 16 * 2) / 3)))
    })
})

describe("which look is drawn", () => {
    const ALL = [...PLAYER_CARD_DESIGNS]

    it("is the one asked for when the plan includes it", () => {
        for (const design of PLAYER_CARD_DESIGNS) {
            expect(resolvePlayerDesign(design, ALL, makePlayerCard())).toBe(design)
        }
    })

    it("is Ultimate for a look outside the plan, a word it doesn't know, or none", () => {
        expect(resolvePlayerDesign("black", ["ultimate"])).toBe("ultimate")
        expect(resolvePlayerDesign("classic", ALL)).toBe("ultimate")
        expect(resolvePlayerDesign(null, ALL)).toBe("ultimate")
    })

    it("is Ultimate for Milestone with no moment", () => {
        expect(resolvePlayerDesign("milestone", ALL, makeEmptyPlayerCard())).toBe("ultimate")
    })
})

describe("the QR codes", () => {
    /** Every QR drawn: the path of its dark modules. */
    const qrs = (html: string) => [...html.matchAll(/<path d="([^"]+)" fill="#0A0A0A"/g)].map((match) => match[1])
    const encodes = (url: string) => qrShape(url).d

    it.each(["post", "story"] as const)("Black's leads to the profile (%s)", (format) => {
        expect(qrs(markup(makePlayerCard(), { design: "black", format }))).toEqual([
            encodes("https://goatza.com/profile/arjun_10?ref=card"),
        ])
    })

    it.each(["post", "story"] as const)("the Scout sheet's leads to the CV when it is public (%s)", (format) => {
        const said = markup(makePlayerCard(), { design: "scout", format })
        expect(qrs(said)).toEqual([encodes("https://goatza.com/cv/arjun_10?ref=card")])
        expect(said).toContain("SCAN FOR MY FULL CV")
    })

    it("the Scout sheet's leads to the profile when the CV isn't public", () => {
        const said = markup(makePlayerCard({ player: { cv_public: false } }), { design: "scout" })
        expect(qrs(said)).toEqual([encodes("https://goatza.com/profile/arjun_10?ref=card")])
        expect(said).toContain("SCAN FOR MY PROFILE")
    })

    it("follows the site it is drawn for", () => {
        const html = renderToStaticMarkup(
            <PlayerCard
                card={makePlayerCard()}
                look={{ design: "black", format: "post", mark: true }}
                origin="https://www.goatza.com/"
            />
        )
        expect(qrs(html)).toEqual([encodes("https://www.goatza.com/profile/arjun_10?ref=card")])
    })
})
