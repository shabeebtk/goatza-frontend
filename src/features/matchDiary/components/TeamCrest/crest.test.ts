import { describe, expect, it } from "vitest"

import {
    MINE_CREST_COLOUR,
    OPPONENT_CREST_COLOURS,
    crestColour,
    crestInitials,
    crestKey,
} from "./crest"

describe("crestInitials", () => {
    it.each([
        ["Kozhikode Football Academy", "KFA"],
        ["Calicut FC U19", "CF"],
        ["Malappuram", "MA"],
        ["St. Joseph's HSS", "SJH"],
        ["", ""],
        ["   ", ""],
        // Age groups in any spelling, and words that start with a digit.
        ["Kerala u-17 Boys", "KB"],
        ["Kochi 1st XI", "KX"],
        // Never more than three.
        ["Royal Malabar Sports Club Academy", "RMS"],
        // Nothing left after the skips: the name's own characters, not a blank.
        ["1860 U19", "18"],
    ])("%j → %j", (name, initials) => {
        expect(crestInitials(name)).toBe(initials)
    })

    it("never splits a Malayalam letter from its vowel sign", () => {
        // "കോഴിക്കോട്": കോ is a consonant (ക) and a vowel sign (ോ), two code
        // points that are one letter on screen.
        const one = crestInitials("കോഴിക്കോട്")
        expect(one.startsWith("കോ")).toBe(true)
        // Two words: the first letter of each, whole.
        expect(crestInitials("കോഴിക്കോട് എഫ്സി")).toBe("കോഎ")
        // No lone vowel sign anywhere: a combining mark never starts a letter.
        for (const name of ["കോഴിക്കോട്", "മലപ്പുറം", "തൃശൂർ എഫ്സി"]) {
            expect(crestInitials(name)).not.toMatch(/^\p{M}/u)
        }
    })

    it("keeps an emoji whole, or leaves it out", () => {
        expect(crestInitials("🔥 Strikers")).toBe("ST")
        expect(Array.from(crestInitials("Fire 🔥 Club")).every((c) => c !== "\uFFFD")).toBe(true)
    })
})

describe("crestColour", () => {
    it("is the brand colour for the player's own side", () => {
        expect(crestColour("Kochi United", "mine")).toBe("var(--color-brand)")
        expect(crestColour("", "mine")).toBe(MINE_CREST_COLOUR)
    })

    it("gives the same opponent the same colour, however it was typed", () => {
        const colour = crestColour("Calicut FC", "opponent")
        expect(crestColour("  calicut   fc ", "opponent")).toBe(colour)
        expect(crestColour("CALICUT FC", "opponent")).toBe(colour)
        expect(crestKey(" CALICUT   FC ")).toBe("calicut fc")
    })

    it("picks from the eight colours, and spreads names across them", () => {
        const names = Array.from({ length: 200 }, (_, index) => `Opponent ${index}`)
        const used = new Set(names.map((name) => crestColour(name, "opponent")))
        for (const colour of used) expect(OPPONENT_CREST_COLOURS).toContain(colour)
        expect(used.size).toBe(OPPONENT_CREST_COLOURS.length)
    })

    it("never hands an opponent a green or teal, which would read as the player's side", () => {
        for (const hex of OPPONENT_CREST_COLOURS) {
            const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
            const max = Math.max(r, g, b)
            const min = Math.min(r, g, b)
            const delta = max - min
            let hue = 0
            if (delta > 0) {
                if (max === r) hue = 60 * (((g - b) / delta) % 6)
                else if (max === g) hue = 60 * ((b - r) / delta + 2)
                else hue = 60 * ((r - g) / delta + 4)
            }
            hue = (hue + 360) % 360
            const saturated = delta > 0.15
            // Green through teal is roughly 75°–195°; a grey has no hue at all.
            expect(saturated && hue >= 75 && hue <= 195).toBe(false)
        }
    })

    it("keeps white letters readable on every opponent colour", () => {
        const luminance = (hex: string) => {
            const [r, g, b] = [1, 3, 5].map((at) => {
                const c = parseInt(hex.slice(at, at + 2), 16) / 255
                return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
            })
            return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        for (const hex of OPPONENT_CREST_COLOURS) {
            // Large bold text: 3:1 is the bar.
            expect(1.05 / (luminance(hex) + 0.05)).toBeGreaterThanOrEqual(3)
        }
    })
})
