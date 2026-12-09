// @vitest-environment jsdom
/**
 * The medal. What this pins: its accessible name ("{name}, {Tier}" or
 * "{name}, not earned yet, {percent}%"); the arc follows the progress and is
 * only drawn when not earned; the tier is on the element for the CSS (and an
 * unknown tier draws uncoloured); gold's pip; the size; and the celebration
 * is off under reduced motion. And one rule of the stylesheet: the ring's
 * svg is positioned, the icon's svg is not (it stays centred).
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import BadgeMedal, { medalLabel, RING_CIRCUMFERENCE } from "./BadgeMedal"

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))

const reducedMotion = (matches: boolean) =>
    vi.stubGlobal(
        "matchMedia",
        vi.fn((query: string) => ({
            matches: matches && query.includes("prefers-reduced-motion"),
            media: query,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        })),
    )

afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
})

describe("the label", () => {
    it("names an earned medal with its tier", () => {
        render(<BadgeMedal icon="mdi:calendar-check" tier="silver" name="Committed" />)
        expect(screen.getByRole("img", { name: "Committed, Silver" })).toBeTruthy()
    })

    it("names an unearned one with how far along it is", () => {
        render(<BadgeMedal icon="mdi:calendar-check" tier={null} name="Committed" progress={0.256} />)
        expect(screen.getByRole("img", { name: "Committed, not earned yet, 26%" })).toBeTruthy()
    })

    it("treats a missing progress as nothing yet", () => {
        expect(medalLabel("Committed", null)).toBe("Committed, not earned yet, 0%")
        expect(medalLabel("Committed", "platinum")).toBe("Committed, Platinum")
    })
})

describe("the arc", () => {
    it("follows the progress", () => {
        const { rerender } = render(<BadgeMedal icon="mdi:x" tier={null} name="Committed" progress={0.25} />)
        const offset = () => Number(screen.getByTestId("badge-arc").getAttribute("stroke-dashoffset"))
        expect(offset()).toBeCloseTo(RING_CIRCUMFERENCE * 0.75)

        rerender(<BadgeMedal icon="mdi:x" tier={null} name="Committed" progress={0.9} />)
        expect(offset()).toBeCloseTo(RING_CIRCUMFERENCE * 0.1)
    })

    it("is not drawn at nothing, nor once earned", () => {
        const { rerender } = render(<BadgeMedal icon="mdi:x" tier={null} name="Committed" progress={0} />)
        expect(screen.queryByTestId("badge-arc")).toBeNull()

        rerender(<BadgeMedal icon="mdi:x" tier="bronze" name="Committed" progress={0.5} />)
        expect(screen.queryByTestId("badge-arc")).toBeNull()
    })
})

describe("the tier", () => {
    it("is on the element for each tier, none when unearned, other for an unknown one", () => {
        const tierOf = (tier: string | null) => {
            cleanup()
            render(<BadgeMedal icon="mdi:x" tier={tier} name="Committed" />)
            return screen.getByRole("img").getAttribute("data-tier")
        }
        expect(tierOf("bronze")).toBe("bronze")
        expect(tierOf("silver")).toBe("silver")
        expect(tierOf("gold")).toBe("gold")
        expect(tierOf(null)).toBe("none")
        expect(tierOf("platinum")).toBe("other")
    })

    it("gives gold, and only gold, its pip", () => {
        const { rerender } = render(<BadgeMedal icon="mdi:x" tier="gold" name="Committed" />)
        expect(screen.getByTestId("badge-pip")).toBeTruthy()
        rerender(<BadgeMedal icon="mdi:x" tier="silver" name="Committed" />)
        expect(screen.queryByTestId("badge-pip")).toBeNull()
    })

    it("is sized 40 / 64 / 112, and draws the icon (or a medal)", () => {
        const { container, rerender } = render(<BadgeMedal icon="" tier="gold" name="Committed" size="sm" />)
        expect(screen.getByRole("img").style.width).toBe("40px")
        expect(container.querySelector('[data-icon="mdi:medal"]')).toBeTruthy()
        rerender(<BadgeMedal icon="mdi:fire" tier="gold" name="Committed" />)
        expect(screen.getByRole("img").style.width).toBe("64px")
        rerender(<BadgeMedal icon="mdi:fire" tier="gold" name="Committed" size="lg" />)
        expect(screen.getByRole("img").style.width).toBe("112px")
        expect(container.querySelector('[data-icon="mdi:fire"]')).toBeTruthy()
    })
})

describe("celebrate", () => {
    it("animates once, with a shine", () => {
        reducedMotion(false)
        render(<BadgeMedal icon="mdi:x" tier="silver" name="Committed" celebrate />)
        expect(screen.getByRole("img").hasAttribute("data-celebrate")).toBe(true)
        expect(screen.getByTestId("badge-shine")).toBeTruthy()
    })

    it("is off under reduced motion: the medal just appears", () => {
        reducedMotion(true)
        render(<BadgeMedal icon="mdi:x" tier="silver" name="Committed" celebrate />)
        expect(screen.getByRole("img").hasAttribute("data-celebrate")).toBe(false)
        expect(screen.queryByTestId("badge-shine")).toBeNull()
    })

    it("is off unless asked", () => {
        reducedMotion(false)
        render(<BadgeMedal icon="mdi:x" tier="silver" name="Committed" />)
        expect(screen.getByRole("img").hasAttribute("data-celebrate")).toBe(false)
    })
})

describe("the stylesheet", () => {
    it("positions only the ring's own svg, never the icon's", () => {
        // The icon is an svg too: `.medal svg` would make it absolute inside its
        // zero-size wrapper and push it off centre, which jsdom can't see.
        const css = readFileSync(join(__dirname, "BadgeMedal.module.css"), "utf8")
        expect(css).toMatch(/\.medal > svg\s*\{[^}]*position:\s*absolute/)
        expect(css).not.toMatch(/\.medal svg\s*\{/)
    })
})
