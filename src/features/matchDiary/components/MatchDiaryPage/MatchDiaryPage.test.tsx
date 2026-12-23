// @vitest-environment jsdom

/**
 * MatchDiaryPage: the page's structure.
 *
 * Results are played matches and nothing else, fixtures live above them, and
 * each way into a match lands in the right place. The overlays are stubbed: each
 * has its own test file, and what matters here is what they are opened with.
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useMatchOutboxStore } from "../../store/matchOutbox.store"
import { useMatchShareStore } from "../../store/matchShare.store"
import { logged, makeEntry, makeFixtureEntry, makeSummary, makeUpcoming } from "../../testing"
import { emptyMatchEntryForm, type MatchEntry, type UpcomingMatch } from "../../types"
import MatchDiaryPage from "./MatchDiaryPage"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

const nav = vi.hoisted(() => ({ search: "", push: vi.fn() }))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: nav.push, back: vi.fn() }),
    useSearchParams: () => new URLSearchParams(nav.search),
}))

vi.mock("@/features/profile/hooks/useSportsQueries", () => ({
    useMyUserSports: () => ({ data: [] }),
    useSportsList: () => ({ data: [] }),
}))

const report = vi.hoisted(() => ({ locked: false, openUpgrade: vi.fn() }))
vi.mock("../../hooks/useMatchFeatures", () => ({
    useMatchFeatures: () => ({
        of: () => ({ name: "", locked: report.locked, message: "", canUpgrade: true }),
        openUpgrade: report.openUpgrade,
        photoLimit: 5,
    }),
}))

const sheetProps = vi.fn()
vi.mock("../MatchEntrySheet/MatchEntrySheet", () => ({
    default: (props: Record<string, unknown>) => {
        sheetProps(props)
        return <div data-testid="sheet" />
    },
}))

vi.mock("../MatchDetailModal/MatchDetailModal", () => ({
    default: ({
        entry,
        onEdit,
        onAddResult,
    }: {
        entry: MatchEntry
        onEdit: () => void
        onAddResult: () => void
    }) => (
        <div data-testid="detail">
            <span>Reading {entry.id}</span>
            <button type="button" onClick={onEdit}>
                Open edit
            </button>
            <button type="button" onClick={onAddResult}>
                Result from the match page
            </button>
        </div>
    ),
}))

vi.mock("../ShowcasePrompt/ShowcasePrompt", () => ({ default: () => null }))

const useMatches = vi.fn()
const upcoming = vi.fn()
const summary = vi.fn()
const lookup = vi.hoisted(() => ({ entry: null as unknown, find: vi.fn() }))
const advancedProps = vi.fn()

vi.mock("../../hooks/useMatchDiary", () => ({
    useMatches: (...args: unknown[]) => useMatches(...args),
    useUpcomingMatches: () => upcoming(),
    useMatchSummary: () => summary(),
    useMatchStatFields: () => ({ data: undefined }),
    useLookedUpMatch: () => lookup,
    invalidateAfterMatchWrite: vi.fn(),
}))

vi.mock("@tanstack/react-query", async (original) => ({
    ...(await original<typeof import("@tanstack/react-query")>()),
    useQueryClient: () => ({}),
}))

// Its own file tests the card. Here: where it sits, what it is given, and
// what a "Best" tap does on the page.
vi.mock("../AdvancedStatsCard/AdvancedStatsCard", () => ({
    default: (props: {
        filters: Record<string, unknown>
        onOpenMatch: (best: { match_id: string; date: string }) => void
    }) => {
        advancedProps(props)
        return (
            <div data-testid="advanced">
                {["a", "far"].map((id) => (
                    <button
                        key={id}
                        type="button"
                        onClick={() => props.onOpenMatch({ match_id: id, date: "2025-03-02" })}
                    >
                        Best {id}
                    </button>
                ))}
            </div>
        )
    },
}))

const entry = (id: string, overrides: Partial<MatchEntry> = {}): MatchEntry =>
    makeEntry({ id, team_display: "", team_name: "", opponent_name: `Opponent ${id}`, ...overrides })

const fixture = (id: string, overrides: Partial<UpcomingMatch> = {}): UpcomingMatch =>
    makeUpcoming({ id, date: "2099-09-01", opponent_name: `Fixture ${id}`, ...overrides })

const query = (results: MatchEntry[], overrides = {}) => ({
    data: { pages: [{ count: results.length, results }], pageParams: [0] },
    isLoading: false,
    isError: false,
    isFetching: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    isPlaceholderData: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
    ...overrides,
})

/** One scenario: what each list holds. */
const setup = ({
    played = [],
    scheduled = [],
    fixtures = [],
}: {
    played?: MatchEntry[]
    scheduled?: MatchEntry[]
    fixtures?: UpcomingMatch[]
}) => {
    useMatches.mockImplementation((filters: { status?: string }) =>
        query(filters.status === "scheduled" ? scheduled : played)
    )
    upcoming.mockReturnValue({ data: { count: fixtures.length, results: fixtures } })
}

const button = (name: string | RegExp) => screen.getByRole("button", { name })
const TOTALS = makeSummary({
    total_matches: 3,
    wins: 2,
    losses: 1,
    current_season: 2026,
    stats: [{ ...logged("Goals", 4), total: 4, entries_count: 3, zero_count: 0 }],
})

beforeEach(() => {
    nav.search = ""
    nav.push.mockClear()
    report.locked = false
    report.openUpgrade.mockClear()
    summary.mockReturnValue({ isPending: false, data: undefined })
    useMatchOutboxStore.setState({ items: [] })
    useMatchShareStore.setState({ target: null })
    useAuthStore.setState({ user: { id: "user-1" } as never })
    window.history.replaceState(null, "", "/matches")
})

afterEach(() => {
    cleanup()
    useMatches.mockReset()
    upcoming.mockReset()
    summary.mockReset()
    sheetProps.mockClear()
    advancedProps.mockClear()
    lookup.entry = null
    lookup.find.mockReset()
})

describe("results", () => {
    it("asks for played matches only", () => {
        setup({ played: [entry("a")] })
        render(<MatchDiaryPage />)

        expect(useMatches.mock.calls[0][0]).toMatchObject({ status: "played" })
        expect(screen.getByText("vs Opponent a")).toBeTruthy()
    })

    it("does not list a fixture among the results", () => {
        setup({
            played: [entry("a")],
            scheduled: [makeFixtureEntry({ id: "f", opponent_name: "Northgate United" })],
            fixtures: [fixture("f", { opponent_name: "Northgate United" })],
        })
        render(<MatchDiaryPage />)
        // STALE (was the exact text "vs Northgate United"): the fixture's line has
        // crests now and names each side on its own. Still exactly once.
        expect(screen.getAllByText(/Northgate United/)).toHaveLength(1)
    })

    it("opens a card as a read, with the edit form over it", () => {
        setup({ played: [entry("a")] })
        render(<MatchDiaryPage />)
        fireEvent.click(button(/Opponent a/))

        expect(screen.getByText("Reading a")).toBeTruthy()
        expect(screen.queryByTestId("sheet")).toBeNull()

        fireEvent.click(button("Open edit"))
        expect(screen.getByTestId("sheet")).toBeTruthy()
        expect(screen.getByTestId("detail")).toBeTruthy()
        expect(sheetProps.mock.lastCall?.[0].startPlayed).toBeFalsy()
    })
})

describe("the states", () => {
    it("welcomes somebody with no matches, and offers no filters", () => {
        setup({})
        render(<MatchDiaryPage />)
        expect(screen.getByText("Your season, in one place")).toBeTruthy()
        expect(screen.queryByRole("combobox")).toBeNull()

        fireEvent.click(button("Log your first match"))
        expect(screen.getByTestId("sheet")).toBeTruthy()
    })

    it("offers a retry when the list fails", () => {
        const refetch = vi.fn()
        useMatches.mockImplementation(() =>
            query([], { data: undefined, isError: true, error: new Error("Nope"), refetch })
        )
        upcoming.mockReturnValue({ data: { count: 0, results: [] } })
        render(<MatchDiaryPage />)
        fireEvent.click(button("Retry"))
        expect(refetch).toHaveBeenCalled()
    })
})

describe("fixtures", () => {
    const five = ["1", "2", "3", "4", "5"].map((id) => fixture(id))

    it("shows three ahead, then all of them behind 'Show all (N)'", () => {
        setup({ played: [entry("a")], fixtures: five })
        render(<MatchDiaryPage />)
        // STALE (was "vs Fixture 3"): the crests' line names each side on its own.
        expect(screen.getByText("Fixture 3")).toBeTruthy()
        expect(screen.queryByText("Fixture 4")).toBeNull()

        fireEvent.click(button("Show all (5)"))
        expect(screen.getByText("Fixture 5")).toBeTruthy()
    })

    it("does not offer 'Show all' when they all fit", () => {
        setup({ fixtures: five.slice(0, 3) })
        render(<MatchDiaryPage />)
        expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull()
    })

    it("opens as a read, and its result goes straight to Played", () => {
        const row = makeFixtureEntry({ id: "1" })
        setup({ scheduled: [row], fixtures: [fixture("1")] })
        render(<MatchDiaryPage />)
        fireEvent.click(screen.getByText("Fixture 1"))
        expect(screen.getByText("Reading 1")).toBeTruthy()

        fireEvent.click(button("Result from the match page"))
        expect(sheetProps).toHaveBeenLastCalledWith(
            expect.objectContaining({ entry: row, startPlayed: true })
        )
    })

    it("looks a fixture up when its full row never loaded", async () => {
        setup({ fixtures: [fixture("1")] })
        const row = makeFixtureEntry({ id: "1" })
        lookup.find.mockImplementation(async () => (lookup.entry = row))
        render(<MatchDiaryPage />)
        fireEvent.click(screen.getByText("Fixture 1"))
        expect(await screen.findByText("Reading 1")).toBeTruthy()
        expect(lookup.find).toHaveBeenCalledWith("1")
    })

    it("asks for a missing result, and opens the form already in Played", () => {
        const late = fixture("late", { is_overdue: true, date: "2020-05-09" })
        setup({ fixtures: [late] })
        render(<MatchDiaryPage />)
        expect(screen.getByText("Missing result")).toBeTruthy()

        fireEvent.click(button(/^Add result/))
        expect(sheetProps).toHaveBeenLastCalledWith(
            expect.objectContaining({ fixture: late, startPlayed: true })
        )
    })

    it("shows small crests beside both names, and keeps Add result's label", () => {
        const late = fixture("late", {
            is_overdue: true,
            date: "2020-05-09",
            team_name: "Kozhikode Football Academy",
            team_display: "Kozhikode Football Academy",
            opponent_name: "Calicut FC U19",
        })
        setup({ fixtures: [late] })
        render(<MatchDiaryPage />)

        const card = screen.getByText("Calicut FC U19").closest("li") as HTMLElement
        expect(card.querySelector('svg[data-crest="mine"]')?.textContent).toBe("KFA")
        expect(card.querySelector('svg[data-crest="opponent"]')?.textContent).toBe("CF")
        expect(within(card).getByText("Kozhikode Football Academy")).toBeTruthy()
        expect(
            within(card).getByRole("button", {
                name: "Add result, Kozhikode Football Academy vs Calicut FC U19",
            })
        ).toBeTruthy()
    })
})

describe("/matches?log=<id>", () => {
    it("opens Add result for a fixture, and takes the parameter off the URL", async () => {
        nav.search = "log=f1"
        window.history.replaceState(null, "", "/matches?log=f1")
        const row = makeFixtureEntry({ id: "f1" })
        lookup.find.mockResolvedValue(row)
        setup({})
        render(<MatchDiaryPage />)

        await waitFor(() =>
            expect(sheetProps).toHaveBeenLastCalledWith(
                expect.objectContaining({ entry: row, startPlayed: true })
            )
        )
        expect(lookup.find).toHaveBeenCalledTimes(1)
        expect(window.location.search).toBe("")
    })

    it("opens the match itself when it already has its result", async () => {
        nav.search = "log=a"
        lookup.find.mockResolvedValue(entry("a"))
        setup({ played: [entry("a")] })
        render(<MatchDiaryPage />)
        expect(await screen.findByText("Reading a")).toBeTruthy()
        expect(screen.queryByTestId("sheet")).toBeNull()
    })

    it("opens the log sheet on a new match for log=new, and takes it off the URL", async () => {
        nav.search = "log=new"
        window.history.replaceState(null, "", "/matches?log=new")
        setup({ played: [entry("a")] })
        render(<MatchDiaryPage />)

        expect(await screen.findByTestId("sheet")).toBeTruthy()
        expect(sheetProps.mock.lastCall?.[0].entry ?? null).toBeNull()
        expect(lookup.find).not.toHaveBeenCalled()
        expect(window.location.search).toBe("")
    })

    it("just shows the diary for a match that is gone", async () => {
        nav.search = "log=gone"
        lookup.find.mockResolvedValue(null)
        setup({ played: [entry("a")] })
        render(<MatchDiaryPage />)
        await act(async () => {})
        expect(screen.queryByTestId("sheet")).toBeNull()
        expect(screen.queryByTestId("detail")).toBeNull()
        expect(screen.getByText("vs Opponent a")).toBeTruthy()
    })
})

describe("matches still on this phone", () => {
    const queue = (status: "pending" | "failed", error: string | null = null) => {
        useMatchOutboxStore.getState().add({
            kind: "create",
            id: "ref-1",
            userId: "user-1",
            form: emptyMatchEntryForm({
                sport: "sport-1",
                date: "2026-05-09",
                opponent_name: "Riverside FC",
            }),
            payload: { sport: "sport-1", date: "2026-05-09", client_ref: "ref-1" },
        })
        useMatchOutboxStore.getState().update("ref-1", { status, error })
    }

    it("says how many are waiting", () => {
        setup({ played: [entry("a")] })
        queue("pending")
        render(<MatchDiaryPage />)
        expect(screen.getByText("1 match waiting to send")).toBeTruthy()
        expect(button("Send now")).toBeTruthy()
    })

    it("gives a refused one back to be fixed, on what was typed", () => {
        setup({ played: [entry("a")] })
        queue("failed", "That date is too old.")
        render(<MatchDiaryPage />)
        expect(screen.getByText(/That date is too old\./)).toBeTruthy()

        fireEvent.click(button("Fix it"))
        expect(sheetProps.mock.lastCall?.[0].resume).toMatchObject({ id: "ref-1" })
    })
})

describe("the season overview", () => {
    it("is compact on a phone, with the stat grid behind a toggle", () => {
        setup({ played: [entry("a")] })
        summary.mockReturnValue({ isPending: false, data: TOTALS })
        render(<MatchDiaryPage />)
        expect(screen.queryByText("Goals")).toBeNull()
        fireEvent.click(button("See all stats"))
        expect(screen.getByText("Goals")).toBeTruthy()
    })

    it("stays out of the way when there are no matches to total", () => {
        setup({})
        summary.mockReturnValue({ isPending: false, data: makeSummary() })
        render(<MatchDiaryPage />)
        expect(screen.queryByRole("button", { name: "See all stats" })).toBeNull()
        expect(screen.queryByTestId("advanced")).toBeNull()
        expect(screen.queryByRole("button", { name: "Season report" })).toBeNull()
    })

    it("opens the player card for the season shown, beside Share", () => {
        setup({ played: [entry("a")] })
        summary.mockReturnValue({ isPending: false, data: TOTALS })
        render(<MatchDiaryPage />)
        fireEvent.click(button("Player card"))
        expect(useMatchShareStore.getState().target).toEqual({
            kind: "player",
            season: 2026,
            sportId: undefined,
        })
    })

    it("opens the report for the season shown, or says what it takes", () => {
        setup({ played: [entry("a")] })
        summary.mockReturnValue({ isPending: false, data: TOTALS })
        const { unmount } = render(<MatchDiaryPage />)
        fireEvent.click(button("Season report"))
        expect(nav.push).toHaveBeenCalledWith("/matches/report?season=2026")
        unmount()

        nav.push.mockClear()
        report.locked = true
        render(<MatchDiaryPage />)
        fireEvent.click(button("Season report"))
        expect(report.openUpgrade).toHaveBeenCalledWith("report")
        expect(nav.push).not.toHaveBeenCalled()
    })
})

describe("advanced stats", () => {
    beforeEach(() => summary.mockReturnValue({ isPending: false, data: TOTALS }))

    it("reads the page's own filters", () => {
        setup({ played: [entry("a")] })
        render(<MatchDiaryPage />)
        expect(advancedProps.mock.lastCall?.[0].filters).toEqual({
            year: undefined,
            sportId: undefined,
        })
    })

    it("opens a Best's match from the list when it is there", async () => {
        setup({ played: [entry("a")] })
        render(<MatchDiaryPage />)
        fireEvent.click(button("Best a"))
        expect(await screen.findByText("Reading a")).toBeTruthy()
        expect(lookup.find).not.toHaveBeenCalled()
    })

    it("looks it up by id when the list never loaded it", async () => {
        setup({ played: [entry("a")] })
        const far = entry("far", { date: "2025-03-02" })
        lookup.find.mockImplementation(async () => (lookup.entry = far))
        render(<MatchDiaryPage />)
        fireEvent.click(button("Best far"))
        expect(await screen.findByText("Reading far")).toBeTruthy()
        expect(lookup.find).toHaveBeenCalledWith("far")
    })
})
