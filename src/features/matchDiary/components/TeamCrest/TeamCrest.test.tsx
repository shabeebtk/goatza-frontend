// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import CrestMatchLine from "./CrestMatchLine"
import TeamCrest from "./TeamCrest"

afterEach(cleanup)

const svg = (container: HTMLElement) => container.querySelector("svg") as SVGSVGElement

describe("TeamCrest", () => {
    it("draws an inline shield with the initials, hidden from screen readers", () => {
        const { container } = render(
            <TeamCrest name="Kozhikode Football Academy" side="mine" />
        )
        const crest = svg(container)
        expect(crest.getAttribute("aria-hidden")).toBe("true")
        expect(crest.getAttribute("data-crest")).toBe("mine")
        expect(crest.querySelector("path")).toBeTruthy()
        expect(crest.querySelector("text")?.textContent).toBe("KFA")
        // The player's side is the brand green.
        expect(crest.querySelector("path")?.getAttribute("style")).toContain("var(--color-brand)")
    })

    it("colours an opponent by its name, the same way every time", () => {
        const first = render(<TeamCrest name="Calicut FC U19" side="opponent" size="sm" />)
        const fill = svg(first.container).querySelector("path")?.getAttribute("style")
        expect(svg(first.container).querySelector("text")?.textContent).toBe("CF")
        first.unmount()

        const again = render(<TeamCrest name="  calicut fc u19" side="opponent" size="sm" />)
        expect(svg(again.container).querySelector("path")?.getAttribute("style")).toBe(fill)
        expect(fill).not.toContain("--color-brand")
    })

    it("shows an unnamed opponent as a dashed shield with a question mark", () => {
        const { container } = render(<TeamCrest name="" side="opponent" />)
        expect(svg(container).getAttribute("data-crest")).toBe("empty")
        expect(svg(container).querySelector("text")?.textContent).toBe("?")
    })

    it("shows the player's side with no team as the green shield and a star", () => {
        const { container } = render(<TeamCrest name="  " side="mine" />)
        expect(svg(container).getAttribute("data-crest")).toBe("mine")
        expect(svg(container).querySelector("text")).toBeNull()
        // The shield and the star.
        expect(svg(container).querySelectorAll("path")).toHaveLength(2)
    })
})

describe("CrestMatchLine", () => {
    it("reads as 'Team vs Opponent', with a crest beside each", () => {
        const { container } = render(
            <CrestMatchLine team="Kochi United" opponent="Riverside FC" />
        )
        expect(container.textContent?.replace(/KU|RF/g, "").replace(/\s+/g, " ").trim()).toBe(
            "Kochi United vs Riverside FC"
        )
        expect(container.querySelectorAll("svg[aria-hidden='true']")).toHaveLength(2)
        expect(screen.getByText("Kochi United").getAttribute("title")).toBe("Kochi United")
    })

    it("stands in for names nobody gave", () => {
        render(<CrestMatchLine team="" opponent="" />)
        expect(screen.getByText("My team")).toBeTruthy()
        expect(screen.getByText("Opponent")).toBeTruthy()
    })
})
