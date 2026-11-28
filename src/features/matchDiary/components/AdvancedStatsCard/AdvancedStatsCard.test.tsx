// @vitest-environment jsdom
/**
 * AdvancedStatsCard: the request it makes (the page's year as the season, as
 * the person), the locked teaser that shows no real number, and the unlocked
 * card — the table, the null per-90 dash, the deltas against last season with
 * their arrows, a Best that opens its match, the rating, months and types.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"
import AdvancedStatsCard, { formatRate, monthLabel, perMatchDelta, PER_90_FOOTNOTE } from "./AdvancedStatsCard"

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/features/plans/hooks/usePlans", () => ({
    useEntitlements: () => ({ data: undefined }),
    featureOf: () => undefined,
}))

const unlocked = (overrides: Record<string, unknown> = {}) => ({
    locked: false,
    sport_id: "sport-1",
    season: 2026,
    matches: 4,
    minutes_total: 240,
    matches_with_minutes: 3,
    per_stat: [
        {
            field_id: "goals",
            name: "Goals",
            short_label: "G",
            unit: "",
            value_type: "integer",
            total: "5.00",
            per_match: 1.25,
            per_90: 1.5,
            best: { value: "3.00", match_id: "m1", date: "2026-08-15", opponent_name: "Kochi FC" },
        },
        {
            field_id: "passes",
            name: "Pass accuracy",
            short_label: "PA",
            unit: "%",
            value_type: "decimal",
            total: "321.00",
            per_match: 80.25,
            per_90: null,
            best: null,
        },
        {
            // Level with last season (0.5 per match both times).
            field_id: "assists",
            name: "Assists",
            short_label: "A",
            unit: "",
            value_type: "integer",
            total: "2.00",
            per_match: 0.5,
            per_90: 0.6,
            best: { value: "1.00", match_id: "m2", date: "2026-08-22", opponent_name: "" },
        },
    ],
    rating: {
        average: 3.8,
        trend: [
            { match_id: "m1", date: "2026-08-15", rating: 4 },
            { match_id: "m2", date: "2026-08-22", rating: 3 },
            { match_id: "m3", date: "2026-09-05", rating: 5 },
        ],
    },
    by_month: [
        { month: "2026-08", matches: 2, wins: 1, draws: 1, losses: 0, minutes: 150 },
        { month: "2026-09", matches: 2, wins: 1, draws: 0, losses: 1, minutes: 90 },
    ],
    by_match_type: [
        { match_type: "league", label: "League", matches: 3, wins: 2, draws: 0, losses: 1 },
        { match_type: "friendly", label: "Friendly", matches: 1, wins: 0, draws: 1, losses: 0 },
    ],
    previous: {
        season: 2025,
        matches: 6,
        per_stat: [
            { field_id: "goals", per_match: 1 },
            { field_id: "passes", per_match: 82.25 },
            { field_id: "assists", per_match: 0.5 },
        ],
    },
    ...overrides,
})

const answer = (data: unknown) => ({ data: { data } })

function renderCard(filters: { year?: number; sportId?: string } = {}, onOpenMatch = vi.fn()) {
    const view = render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <AdvancedStatsCard filters={filters} onOpenMatch={onOpenMatch} />
        </QueryClientProvider>
    )
    return { ...view, onOpenMatch }
}

beforeEach(() => {
    mocks.get.mockReset()
    useUpgradeSheetStore.setState({ payload: null })
    useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(() => cleanup())

describe("the request", () => {
    it("passes the page's year as the season and its sport, as the person", async () => {
        mocks.get.mockResolvedValue(answer(unlocked()))
        renderCard({ year: 2026, sportId: "sport-1" })

        await screen.findByText("Goals")
        expect(mocks.get).toHaveBeenCalledWith("/matches/insights", {
            actor: { type: "user" },
            params: { season: 2026, sport_id: "sport-1" },
        })
    })

    it("asks for every season when no year is picked, and lets the server pick the sport", async () => {
        mocks.get.mockResolvedValue(answer(unlocked({ season: "all", previous: null })))
        renderCard()

        await screen.findByText("Goals")
        expect(mocks.get).toHaveBeenCalledWith("/matches/insights", {
            actor: { type: "user" },
            params: { season: "all" },
        })
    })
})

describe("locked", () => {
    it("shows the count and blurred shapes, never a real number, and opens the upgrade sheet", async () => {
        mocks.get.mockResolvedValue(answer({ locked: true, sport_id: "sport-1", season: 2026, matches: 7 }))
        const { container } = renderCard({ year: 2026 })

        expect(await screen.findByText("7 matches logged")).toBeTruthy()
        expect(container.querySelector("table")).toBeNull()
        // The only figure on the card is the match count ("per-90s" is a word).
        const text = (container.textContent ?? "")
            .replace("7 matches logged", "")
            .replace("See your per-90s, bests and trends with Pro", "")
        expect(text).not.toMatch(/\d/)

        fireEvent.click(screen.getByRole("button", { name: /See your per-90s, bests and trends with Pro/ }))
        expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.match_stats")
    })

    it("says one match, not one matches", async () => {
        mocks.get.mockResolvedValue(answer({ locked: true, sport_id: null, season: "all", matches: 1 }))
        renderCard()
        expect(await screen.findByText("1 match logged")).toBeTruthy()
    })
})

describe("unlocked", () => {
    it("renders the table, a dash for a null per 90, and the footnote", async () => {
        mocks.get.mockResolvedValue(answer(unlocked()))
        renderCard({ year: 2026 })

        await screen.findByText("Goals")
        const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent)
        expect(headers).toEqual(["Stat", "Total", "Per match", "Per 90", "Best"])

        const goals = screen.getByRole("rowheader", { name: "Goals" }).closest("tr") as HTMLElement
        const goalCells = Array.from(goals.querySelectorAll("td")).map((cell) => cell.textContent)
        expect(goalCells[0]).toBe("5")
        expect(goalCells[1]).toContain("1.25")
        expect(goalCells[2]).toBe("1.5")

        const passes = screen.getByRole("rowheader", { name: /Pass accuracy/ }).closest("tr") as HTMLElement
        const passCells = Array.from(passes.querySelectorAll("td")).map((cell) => cell.textContent)
        expect(passCells[0]).toBe("321")
        expect(passCells[2]).toBe("—")
        expect(passCells[3]).toBe("—")

        expect(screen.getByText(PER_90_FOOTNOTE)).toBeTruthy()
    })

    it("shows each change against last season as an arrow and a number, with words for a screen reader", async () => {
        mocks.get.mockResolvedValue(answer(unlocked()))
        renderCard({ year: 2026 })

        await screen.findByText("Goals")
        expect(screen.getByText("▲▼ per match vs 2025")).toBeTruthy()

        const up = screen.getByLabelText("Up 0.25 per match on 2025")
        expect(up.textContent).toBe("▲ 0.25")
        const down = screen.getByLabelText("Down 2 per match on 2025")
        expect(down.textContent).toBe("▼ 2")
        expect(screen.getByLabelText("Same as 2025").textContent).toBe("= 0")
    })

    it("shows no change at all when there is no previous season", async () => {
        mocks.get.mockResolvedValue(answer(unlocked({ previous: null })))
        renderCard({ year: 2026 })

        await screen.findByText("Goals")
        expect(screen.queryByText(/per match vs/)).toBeNull()
        expect(screen.queryByText(/▲|▼/)).toBeNull()
    })

    it("opens the best match from its cell", async () => {
        mocks.get.mockResolvedValue(answer(unlocked()))
        const { onOpenMatch } = renderCard({ year: 2026 })

        const best = await screen.findByRole("button", { name: /Best Goals: 3 against Kochi FC on 15 Aug 2026/ })
        fireEvent.click(best)

        expect(onOpenMatch).toHaveBeenCalledWith({
            value: 3,
            match_id: "m1",
            date: "2026-08-15",
            opponent_name: "Kochi FC",
        })
    })

    it("draws the rating trend with its average, the months and the match types", async () => {
        mocks.get.mockResolvedValue(answer(unlocked()))
        renderCard({ year: 2026 })

        await screen.findByText("Goals")
        expect(screen.getByRole("img", { name: /last 3 ratings, oldest first: 4, 3, 5/ })).toBeTruthy()
        expect(screen.getByText("3.8")).toBeTruthy()

        expect(screen.getByLabelText("August 2026: 2 matches, 1 won, 1 drawn, 0 lost")).toBeTruthy()
        expect(screen.getByLabelText("September 2026: 2 matches, 1 won, 0 drawn, 1 lost")).toBeTruthy()

        expect(screen.getByText("League")).toBeTruthy()
        expect(screen.getByText("3 matches · 2W 0D 1L")).toBeTruthy()
        expect(screen.getByText("1 match · 0W 1D 0L")).toBeTruthy()
    })
})

const month = (value: string, matches = 1) => ({
    month: value,
    matches,
    wins: matches,
    draws: 0,
    losses: 0,
    minutes: 90 * matches,
})

describe("by month", () => {
    it("shows the bare month when every bar is in one year", async () => {
        mocks.get.mockResolvedValue(
            answer(unlocked({ by_month: [month("2026-10"), month("2026-11", 2)] }))
        )
        const { container } = renderCard({ year: 2026 })

        await screen.findByText("Goals")
        expect(screen.getByText("Oct")).toBeTruthy()
        expect(screen.getByText("Nov")).toBeTruthy()
        expect(container.textContent).not.toContain("’")
    })

    it("adds a short year to every label when the months span two years", async () => {
        mocks.get.mockResolvedValue(
            answer(
                unlocked({
                    season: "all",
                    previous: null,
                    by_month: [month("2025-10"), month("2026-09"), month("2026-10"), month("2026-11")],
                })
            )
        )
        renderCard()

        await screen.findByText("Goals")
        expect(screen.getByText("Oct ’25")).toBeTruthy()
        expect(screen.getByText("Sep ’26")).toBeTruthy()
        expect(screen.getByText("Oct ’26")).toBeTruthy()
        expect(screen.getByText("Nov ’26")).toBeTruthy()
        expect(screen.queryByText("Oct")).toBeNull()
    })

    it("keeps the full month and year for a screen reader", async () => {
        mocks.get.mockResolvedValue(
            answer(unlocked({ season: "all", previous: null, by_month: [month("2025-10"), month("2026-09", 3)] }))
        )
        renderCard()

        await screen.findByText("Goals")
        expect(screen.getByLabelText("October 2025: 1 match, 1 won, 0 drawn, 0 lost")).toBeTruthy()
        expect(screen.getByLabelText("September 2026: 3 matches, 3 won, 0 drawn, 0 lost")).toBeTruthy()
    })
})

const stat = (fieldId: string, name: string, total: string, best: Record<string, unknown> | null = null) => ({
    field_id: fieldId,
    name,
    short_label: name.slice(0, 2),
    unit: "",
    value_type: "integer",
    total,
    per_match: Number(total) / 4,
    per_90: null,
    best,
})

const BEST = { value: "2.00", match_id: "m1", date: "2026-08-15", opponent_name: "" }

const rowNames = () => screen.getAllByRole("rowheader").map((cell) => cell.textContent)

describe("stats nobody logs", () => {
    // Goals and Passes are logged (Passes has a total but no best: still a
    // number worth showing); Tackles and Saves are 0 with no best.
    const mixed = [
        stat("goals", "Goals", "5.00", BEST),
        stat("tackles", "Tackles", "0.00"),
        stat("passes", "Passes", "40.00"),
        stat("saves", "Saves", "0.00"),
    ]

    it("hides the empty rows under a button that names how many", async () => {
        mocks.get.mockResolvedValue(answer(unlocked({ per_stat: mixed, previous: null })))
        renderCard({ year: 2026 })

        await screen.findByText("Goals")
        expect(rowNames()).toEqual(["Goals", "Passes"])

        const more = screen.getByRole("button", { name: "Show 2 more stats" })
        expect(more.getAttribute("aria-expanded")).toBe("false")
        // The footnote about per 90 stays.
        expect(screen.getByText(PER_90_FOOTNOTE)).toBeTruthy()
    })

    it("reveals them under the logged ones and hides them again", async () => {
        mocks.get.mockResolvedValue(answer(unlocked({ per_stat: mixed, previous: null })))
        renderCard({ year: 2026 })

        fireEvent.click(await screen.findByRole("button", { name: "Show 2 more stats" }))

        expect(rowNames()).toEqual(["Goals", "Passes", "Tackles", "Saves"])
        const fewer = screen.getByRole("button", { name: "Show fewer" })
        expect(fewer.getAttribute("aria-expanded")).toBe("true")
        expect(document.getElementById(fewer.getAttribute("aria-controls") ?? "")?.tagName).toBe("TABLE")

        fireEvent.click(fewer)
        expect(rowNames()).toEqual(["Goals", "Passes"])
        expect(screen.getByRole("button", { name: "Show 2 more stats" }).getAttribute("aria-expanded")).toBe(
            "false"
        )
    })

    it("says one stat, not one stats", async () => {
        mocks.get.mockResolvedValue(
            answer(unlocked({ per_stat: [stat("goals", "Goals", "5.00", BEST), stat("saves", "Saves", "0.00")] }))
        )
        renderCard({ year: 2026 })
        expect(await screen.findByRole("button", { name: "Show 1 more stat" })).toBeTruthy()
    })

    it("has no button when every stat is logged", async () => {
        mocks.get.mockResolvedValue(answer(unlocked()))
        renderCard({ year: 2026 })

        await screen.findByText("Goals")
        expect(rowNames()).toEqual(["Goals", "Pass accuracy (%)", "Assists"])
        expect(screen.queryByRole("button", { name: /more stat|Show fewer/ })).toBeNull()
    })

    it("shows every row, with no button, when nothing is logged at all", async () => {
        mocks.get.mockResolvedValue(
            answer(
                unlocked({
                    per_stat: [stat("tackles", "Tackles", "0.00"), stat("saves", "Saves", "0.00")],
                    previous: null,
                })
            )
        )
        renderCard({ year: 2026 })

        await screen.findByText("Tackles")
        expect(rowNames()).toEqual(["Tackles", "Saves"])
        expect(screen.queryByRole("button", { name: /more stat|Show fewer/ })).toBeNull()
    })
})

describe("states", () => {
    it("shows nothing when no match is in scope", async () => {
        mocks.get.mockResolvedValue(answer(unlocked({ matches: 0, per_stat: [], by_month: [], by_match_type: [] })))
        const { container } = renderCard()

        await waitFor(() => expect(mocks.get).toHaveBeenCalled())
        await waitFor(() => expect(container.querySelector('[aria-hidden="true"]')).toBeNull())
        expect(container.textContent).toBe("")
    })

    it("shows a skeleton while loading, and a calm retry on failure", async () => {
        // A 4xx is a settled answer the diary's reads never retry on their own.
        const refused = Object.assign(new Error("refused"), {
            isAxiosError: true,
            response: { status: 400, data: { message: "Choose a season." } },
        })
        mocks.get.mockRejectedValueOnce(refused).mockResolvedValue(answer(unlocked()))
        const { container } = renderCard()

        expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull()
        fireEvent.click(await screen.findByRole("button", { name: "Try again" }))

        expect(await screen.findByText("Goals")).toBeTruthy()
        expect(mocks.get).toHaveBeenCalledTimes(2)
    })
})

describe("helpers", () => {
    it("formats a rate to two decimals at most, and a null as a dash", () => {
        expect(formatRate(1.5)).toBe("1.5")
        expect(formatRate(1.256)).toBe("1.26")
        expect(formatRate(2)).toBe("2")
        expect(formatRate(null)).toBe("—")
    })

    it("labels a month with its short year only when asked", () => {
        expect(monthLabel("2025-10", false)).toBe("Oct")
        expect(monthLabel("2025-10", true)).toBe("Oct ’25")
    })

    it("compares per match only when both seasons have one", () => {
        expect(perMatchDelta(1.25, 1)).toBe(0.25)
        expect(perMatchDelta(80.25, 82.25)).toBe(-2)
        expect(perMatchDelta(null, 1)).toBeNull()
        expect(perMatchDelta(1, undefined)).toBeNull()
    })
})
