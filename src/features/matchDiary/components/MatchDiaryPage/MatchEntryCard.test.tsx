// @vitest-environment jsdom

/**
 * The cards: what a match and a fixture show, and what they refuse to show.
 *
 * Most of what is worth pinning is the failure a compact card invites: one that
 * invents something. An absent stat drawn as "0" or a score on a match that
 * never had one is a claim the player didn't make.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { logged, makeEntry, makeOldEntry, makeUpcoming } from "../../testing"
import FixtureCard from "./FixtureCard"
import { MatchEntryCard } from "./MatchEntryCard"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(2026, 4, 12, 12, 0))
})
afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

const draw = (overrides = {}, make = makeEntry) =>
    render(<MatchEntryCard entry={make(overrides)} onOpen={vi.fn()} />)

describe("a match", () => {
    it("leads with the result and the score, then who played, then when", () => {
        draw({
            competition_name: "District League",
            match_format: "seven",
            venue_type: "home",
        })
        expect(screen.getByRole("img", { name: "Won 3–1" }).textContent).toBe("3–1W")
        expect(screen.getByText("Kochi United vs Riverside FC")).toBeTruthy()
        expect(screen.getByText("Sat 9 May · District League · 7-a-side · H")).toBeTruthy()
    })

    it.each([
        ["win", "Won 2–1", "2–1W", "2–1"],
        ["draw", "Drawn 1–1", "1–1D", "1–1"],
        ["loss", "Lost 0–2", "0–2L", "0–2"],
    ] as const)("says a %s in a letter as well as a colour", (result, name, text, score) => {
        draw({ result, score_display: score })
        expect(screen.getByRole("img", { name }).textContent).toBe(text)
    })

    it("marks a shootout", () => {
        draw({ result: "win", score_display: "1–1 (4–3 pens)" })
        expect(screen.getByRole("img", { name: "Won 1–1 on penalties" }).textContent).toBe(
            "1–1W · pens"
        )
    })

    it("keeps the plain letter for a match logged before there were scores", () => {
        draw({}, makeOldEntry)
        expect(screen.getByRole("img", { name: "Won" }).textContent).toBe("W")
        expect(screen.queryByText(/–/)).toBeNull()
    })

    it("claims nothing for an old match with no result", () => {
        draw({ result: "na" }, makeOldEntry)
        expect(screen.getByRole("img", { name: "No result" }).textContent).toBe("–")
        expect(screen.queryByText(/not applicable/i)).toBeNull()
    })

    it("falls back to the match type and leaves out the usual 11-a-side", () => {
        draw({ match_format: "eleven" })
        expect(screen.getByText("Sat 9 May · League")).toBeTruthy()
    })

    it("adds the year once it isn't this one", () => {
        draw({ date: "2025-12-20" })
        expect(screen.getByText("Sat 20 Dec 2025 · League")).toBeTruthy()
    })

    it("names what it knows about who played", () => {
        const { unmount } = draw({ team_name: "", team_display: "" })
        expect(screen.getByText("vs Riverside FC")).toBeTruthy()
        unmount()
        draw({ team_name: "", team_display: "", opponent_name: " " })
        expect(screen.getByText("Match")).toBeTruthy()
    })

    it("shows my goals and assists, in the singular at one, and never a zero", () => {
        const { unmount } = draw({ stats: [logged("Goals", 2), logged("Assists", 1)] })
        expect(screen.getByRole("img", { name: "2 goals" }).textContent).toBe("2")
        expect(screen.getByRole("img", { name: "1 assist" }).textContent).toBe("1")
        unmount()

        draw({ stats: [logged("Goals", 0)] })
        expect(screen.queryByRole("img", { name: /goal/ })).toBeNull()
        expect(screen.queryByRole("img", { name: /assist/ })).toBeNull()
    })

    it("has room for two highlights, best first", () => {
        draw({ highlights: ["hat_trick", "player_of_match", "captain"] })
        expect(screen.getByText("Hat-trick")).toBeTruthy()
        expect(screen.getByText("MOTM")).toBeTruthy()
        expect(screen.queryByText("Captain")).toBeNull()
    })

    it("shows a photo only when there is one", () => {
        const { container, unmount } = draw()
        expect(container.querySelector("img")).toBeNull()
        unmount()
        expect(
            draw({ photo_url: "https://media.test/1.jpg" }).container.querySelector("img")
        ).toBeTruthy()
    })

    it("a photo that fails to load is simply not shown", () => {
        const none = draw().container.innerHTML
        cleanup()

        const { container } = draw({ photo_url: "https://media.test/gone.jpg" })
        fireEvent.error(container.querySelector("img")!)

        expect(container.querySelector("img")).toBeNull()
        // No placeholder, no broken-image box: the card a match with no photo is.
        expect(container.innerHTML).toBe(none)
    })

    it("reads as one sentence, and opens the match", () => {
        const onOpen = vi.fn()
        const entry = makeEntry({
            competition_name: "District League",
            venue_type: "away",
            stats: [logged("Goals", 3), logged("Assists", 1)],
            highlights: ["hat_trick"],
        })
        render(<MatchEntryCard entry={entry} onOpen={onOpen} />)
        fireEvent.click(
            screen.getByRole("button", {
                name: "Kochi United vs Riverside FC, Won 3–1, 9 May 2026, District League, Away, 3 goals, 1 assist, Hat-trick",
            })
        )
        expect(onOpen).toHaveBeenCalledWith(entry)
    })
})

describe("a fixture", () => {
    const show = (overrides = {}, waiting = false) => {
        const onAddResult = vi.fn()
        const onOpen = vi.fn()
        const fixture = makeUpcoming(overrides)
        render(
            <ul>
                <FixtureCard
                    fixture={fixture}
                    waiting={waiting}
                    onOpen={onOpen}
                    onAddResult={onAddResult}
                />
            </ul>
        )
        return { fixture, onAddResult, onOpen }
    }
    const addResult = () => screen.queryByRole("button", { name: /^Add result/ })

    it("counts down, with no result to add yet", () => {
        show({ date: "2026-05-15", kickoff_time: "16:30:00", competition_name: "District League" })
        expect(screen.getByText(/Fri 15 May · 4:30 PM/)).toBeTruthy()
        expect(screen.getByText("in 3 days")).toBeTruthy()
        expect(screen.getByText("District League")).toBeTruthy()
        expect(addResult()).toBeNull()
    })

    it("takes a result from kick-off on the day", () => {
        show({ date: "2026-05-12", kickoff_time: "11:00:00" })
        expect(screen.getByText("Today 11:00 AM")).toBeTruthy()
        expect(addResult()).toBeTruthy()
    })

    it("does not take one before it", () => {
        show({ date: "2026-05-12", kickoff_time: "18:00:00" })
        expect(addResult()).toBeNull()
    })

    it("says the result is missing once its day has passed, and asks for it", () => {
        const { fixture, onAddResult, onOpen } = show({ date: "2026-05-09", is_overdue: true })
        expect(screen.getByText("Missing result")).toBeTruthy()
        fireEvent.click(addResult() as HTMLElement)
        expect(onAddResult).toHaveBeenCalledWith(fixture)
        expect(onOpen).not.toHaveBeenCalled()
    })

    it("doesn't ask again while the result waits on this phone", () => {
        show({ date: "2026-05-09", is_overdue: true }, true)
        expect(screen.getByText("Waiting to send")).toBeTruthy()
        expect(addResult()).toBeNull()
    })
})
