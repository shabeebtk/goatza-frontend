// @vitest-environment jsdom

/**
 * The summary card and its sparkline.
 *
 * Two things are pinned, and both are promises the card makes rather than
 * details of how it looks:
 *
 *   1. THE SPARSE CASE. Almost every player who sees this in month one has
 *      three matches, not a season. A card that only reads correctly when full
 *      is a card that reads as broken to everybody new, and that is not
 *      something a screenshot of the layout would catch.
 *   2. THE GAPS. An unrated match breaks the line. Interpolating across it
 *      would draw a rating the player never gave — the one number on this card
 *      that is purely their own opinion.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

import { makeSummary } from "../../testing"
import type { MatchSummary } from "../../types"
import FormTrend from "../FormTrend/FormTrend"
import SeasonSummaryCard from "./SeasonSummaryCard"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

afterEach(cleanup)

const summary = (overrides: Partial<MatchSummary> = {}): MatchSummary =>
    makeSummary({
        total_matches: 23,
        wins: 14,
        draws: 4,
        losses: 5,
        minutes_total: 1870,
        average_rating: 3.8,
        ...overrides,
    })

const goals = (total: number) => ({
    stat_field_id: "s1",
    name: "Goals",
    name_singular: "Goal",
    short_label: "G",
    unit: "",
    value_type: "integer" as const,
    total,
    entries_count: 12,
    zero_count: 2,
})

// ── Headline ──────────────────────────────────────────────────

describe("the headline", () => {
    it("leads with matches, then the catalog's leading stat, then minutes", () => {
        render(<SeasonSummaryCard summary={summary({ stats: [goals(14)] })} />)

        const headline = screen.getByText(/matches/).textContent ?? ""

        expect(headline).toContain("23")
        expect(headline).toContain("14 goals")
        // Grouped without toLocaleString, which would differ between the server
        // pass and the browser and desync hydration on the profile.
        expect(headline).toContain("1,870 minutes")
    })

    it("orders stats by the catalog, not by which total is biggest", () => {
        // The trap this guards: a striker's biggest football number is "40
        // shots", and headlining that over "14 goals" would be arithmetically
        // right and completely wrong. Catalog order is a human saying which
        // stats matter, and the API sends the rows in it — so the two that
        // lead are the first two, and the largest total is left out.
        render(
            <SeasonSummaryCard
                summary={summary({
                    stats: [
                        goals(14),
                        { ...goals(6), stat_field_id: "s2", name: "Assists" },
                        { ...goals(40), stat_field_id: "s3", name: "Shots" },
                    ],
                })}
            />
        )

        const headline = screen.getByText(/matches/).textContent ?? ""

        expect(headline).toContain("14 goals")
        expect(headline).toContain("6 assists")
        expect(headline).not.toContain("40 shots")
    })

    it("puts real spaces between the figures, so the line can break", () => {
        // Not a formatting nicety: with the separator as a CSS ::before and no
        // whitespace in the markup, this line has no break opportunity and
        // overflows a 320px card.
        render(<SeasonSummaryCard summary={summary({ stats: [goals(14)] })} />)

        expect(screen.getByText(/matches/).textContent).toContain(
            "matches ·\u00A014 goals ·\u00A01,870 minutes"
        )
    })

    it("keeps each separator with the figure after it, so no line ends on a dot", () => {
        render(<SeasonSummaryCard summary={summary({ stats: [goals(14)] })} />)

        const headline = screen.getByText(/matches/)
        const dots = Array.from(headline.querySelectorAll('[aria-hidden="true"]'))
        expect(dots).toHaveLength(2)
        for (const dot of dots) {
            const part = dot.parentElement as HTMLElement
            // The nowrap part: the dot, a space that can't break, the figure.
            expect(part).not.toBe(headline)
            expect(part.className).toContain("headlinePart")
            expect(part.textContent).toMatch(/^·\u00A0\S/)
            expect(part.previousSibling?.textContent).toBe(" ")
        }
    })

    it("says 'goal', not 'goals', at a total of one", () => {
        render(<SeasonSummaryCard summary={summary({ stats: [goals(1)] })} />)

        const headline = screen.getByText(/matches/).textContent
        expect(headline).toContain("1 goal ")
        expect(headline).not.toContain("1 goals")
    })

    it("still has something to say with no stats logged at all", () => {
        render(<SeasonSummaryCard summary={summary()} />)

        const headline = screen.getByText(/matches/).textContent ?? ""
        expect(headline).toContain("23")
        expect(headline).toContain("1,870 minutes")
    })
})

// ── The sparse case ───────────────────────────────────────────

describe("three matches logged", () => {
    const sparse = summary({
        total_matches: 3,
        wins: 2,
        draws: 0,
        losses: 1,
        minutes_total: 210,
        form: [],
        stats: [goals(1)],
    })

    it("reads correctly and draws only the bands it has", () => {
        const { container } = render(<SeasonSummaryCard summary={sparse} />)

        expect(screen.getByText(/matches/).textContent).toContain("3")

        // Two bands, not three with an invisible zero-width draw.
        expect(container.querySelectorAll("[data-tone]").length / 2).toBe(2)
        expect(screen.getByLabelText(/2 won, 0 drawn, 1 lost/)).toBeTruthy()
    })

    it("does not call one week a streak", () => {
        const { rerender } = render(
            <SeasonSummaryCard summary={sparse} streakWeeks={1} />
        )
        expect(screen.queryByText(/week/)).toBeNull()

        rerender(<SeasonSummaryCard summary={sparse} streakWeeks={2} />)
        expect(screen.getByText("Active 2 weeks running")).toBeTruthy()
    })

    it("shows a fourth band for matches nobody kept score in", () => {
        // wins + draws + losses < total_matches: a friendly logged with no
        // result. Rescaling three numbers to 100% would misstate the season.
        render(
            <SeasonSummaryCard
                summary={summary({
                    total_matches: 10,
                    wins: 4,
                    draws: 1,
                    losses: 2,
                })}
            />
        )

        expect(
            screen.getByLabelText(/3 with no result recorded/)
        ).toBeTruthy()
    })
})

describe("what stood out", () => {
    it("is said in words, each in the singular at one", () => {
        render(
            <SeasonSummaryCard
                summary={summary({ hat_tricks: 1, clean_sheets: 3, player_of_match_count: 2 })}
            />
        )
        const list = screen.getByRole("list", { name: "Season highlights" })
        expect(Array.from(list.children).map((line) => line.textContent)).toEqual([
            "1 hat-trick",
            "3 clean sheets",
            "2× player of the match",
        ])
    })

    it("is not there when nothing did", () => {
        render(<SeasonSummaryCard summary={summary()} />)
        expect(screen.queryByRole("list", { name: "Season highlights" })).toBeNull()
    })
})

describe("sharing the season", () => {
    it("is offered only where the card is given a way to do it", () => {
        const onShare = vi.fn()
        const { rerender } = render(<SeasonSummaryCard summary={summary()} />)
        expect(screen.queryByRole("button", { name: "Share" })).toBeNull()

        rerender(<SeasonSummaryCard summary={summary()} onShare={onShare} />)
        fireEvent.click(screen.getByRole("button", { name: "Share" }))
        expect(onShare).toHaveBeenCalledTimes(1)
    })

    it("has a Player card button beside Share where it is given one", () => {
        const onPlayerCard = vi.fn()
        const { rerender } = render(<SeasonSummaryCard summary={summary()} onShare={vi.fn()} />)
        expect(screen.queryByRole("button", { name: "Player card" })).toBeNull()

        rerender(<SeasonSummaryCard summary={summary()} onShare={vi.fn()} onPlayerCard={onPlayerCard} />)
        fireEvent.click(screen.getByRole("button", { name: "Player card" }))
        expect(onPlayerCard).toHaveBeenCalledTimes(1)
        // Before Share, in reading order.
        const names = screen.getAllByRole("button").map((button) => button.textContent)
        expect(names.indexOf("Player card")).toBeLessThan(names.indexOf("Share"))
    })
})

// ── FormTrend ─────────────────────────────────────────────────

describe("compact", () => {
    it("keeps the stat grid behind a toggle", () => {
        render(<SeasonSummaryCard summary={summary({ stats: [goals(14)] })} compact />)

        const toggle = screen.getByRole("button", { name: "See all stats" })
        expect(toggle.getAttribute("aria-expanded")).toBe("false")
        // The figure is in the headline either way. The grid's own label is not.
        expect(screen.queryByText("Goals")).toBeNull()

        fireEvent.click(toggle)

        expect(screen.getByText("Goals")).toBeTruthy()
        expect(
            screen.getByRole("button", { name: "Hide stats" }).getAttribute("aria-expanded")
        ).toBe("true")
    })

    it("offers no toggle when nothing was logged, and none outside compact", () => {
        const { unmount } = render(<SeasonSummaryCard summary={summary()} compact />)
        expect(screen.queryByRole("button", { name: "See all stats" })).toBeNull()
        unmount()

        render(<SeasonSummaryCard summary={summary({ stats: [goals(14)] })} />)
        expect(screen.queryByRole("button", { name: "See all stats" })).toBeNull()
        expect(screen.getByText("Goals")).toBeTruthy()
    })
})

describe("FormTrend", () => {
    it("stays hidden below three rated matches", () => {
        const { container } = render(<FormTrend ratings={[4, null, 3]} />)
        expect(container.innerHTML).toBe("")
    })

    it("says how many matches it covers, gaps included", () => {
        render(<FormTrend ratings={[4, 3, 5, null]} />)
        expect(screen.getByText(/Form · last 4/)).toBeTruthy()
        expect(screen.getByText("avg 4.0")).toBeTruthy()
    })

    it("breaks the line at a gap instead of drawing through it", () => {
        // Two runs of three: 4,3,5 — gap — 4,5,4. One polyline each, never one
        // continuous line across the missing match.
        const { container } = render(
            <FormTrend ratings={[4, 3, 5, null, 4, 5, 4]} />
        )

        expect(container.querySelectorAll("polyline").length).toBe(2)
        // A dot per rated match, and none for the gap.
        expect(container.querySelectorAll("[data-dot]").length).toBe(6)
    })

    it("still marks a rated match stranded between two gaps", () => {
        const { container } = render(
            <FormTrend ratings={[4, 3, 5, null, 4, null, 5]} />
        )

        // The lone 4 gets no line of its own but must not disappear.
        expect(container.querySelectorAll("polyline").length).toBe(1)
        expect(container.querySelectorAll("[data-dot]").length).toBe(5)
    })

    it("draws guide lines at 1, 3 and 5, and makes only the latest dot bigger", () => {
        const { container } = render(<FormTrend ratings={[4, 3, 5, null, 4]} />)

        expect(container.querySelectorAll("line").length).toBe(3)

        const dots = Array.from(container.querySelectorAll("[data-dot]"))
        const last = dots[dots.length - 1]
        expect(dots.filter((dot) => dot.className === last.className)).toHaveLength(1)
    })

    it("says the trend in words, because a sparkline says nothing to a reader", () => {
        render(<FormTrend ratings={[2, 2, 2, null, 5, 5, 5]} />)

        const label = screen.getByRole("img").getAttribute("aria-label") ?? ""

        expect(label).toContain("6 rated")
        expect(label).toContain("trending up")
        expect(label).toContain("1 not rated")
    })
})
