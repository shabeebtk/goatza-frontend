// @vitest-environment jsdom
/**
 * /training/history: the tab lives in ?tab= (router.replace, no scroll);
 * sessions come grouped by month, with the free history's hidden count
 * offered with Pro at the end; the calendar is Monday first, marks training
 * and match days, and says what was on a tapped day; bests open the session
 * they were set in; Progress is the weekly overview. Each tab has its own
 * empty state.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { SessionItem } from "../../types"
import TrainingHistory, { parseHistoryTab } from "./TrainingHistory"

const mocks = vi.hoisted(() => ({
    replace: vi.fn(),
    upgrade: vi.fn(),
    useCalendar: vi.fn(),
    sessions: {} as Record<string, unknown>,
    calendar: {} as Record<string, unknown>,
    bests: {} as Record<string, unknown>,
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }))
vi.mock("@/shared/hooks/useSmartBack", () => ({ useSmartBack: () => vi.fn() }))
vi.mock("@/features/posts/hooks/useLoadMoreSentinel", () => ({ useLoadMoreSentinel: () => () => {} }))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("../WeeklyProgress/WeeklyProgress", () => ({ default: () => <div data-testid="weekly-progress" /> }))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({
        units: { units_weight: "kg", units_distance: "metric" },
        timeZone: "Asia/Kolkata",
        today: "2026-12-06",
        settings: undefined,
    }),
}))
vi.mock("../../hooks/useTraining", () => ({
    useSessions: () => mocks.sessions,
    useTrainingBests: () => mocks.bests,
    useTrainingCalendar: (month: string) => {
        mocks.useCalendar(month)
        return mocks.calendar
    },
}))

const session = (id: string, local_date: string, overrides: Partial<SessionItem> = {}): SessionItem =>
    ({
        id,
        name: `Session ${id}`,
        local_date,
        duration_seconds: 2700,
        stats: { highlight: { kind: "touches", value: 320 } },
        preview: ["Toe taps", "Sole rolls"],
        exercises_count: 4,
        pb_count: 0,
        ...overrides,
    }) as unknown as SessionItem

const pages = (results: SessionItem[], hidden = 0) => ({ pages: [{ results, history_limit: { hidden_count: hidden } }] })

const sessionsQuery = (data: unknown, overrides = {}) => ({
    data,
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
    ...overrides,
})

const setTab = (search: string) => window.history.replaceState(null, "", `/training/history${search}`)

beforeEach(() => {
    mocks.replace.mockReset()
    mocks.upgrade.mockReset()
    mocks.useCalendar.mockReset()
    mocks.sessions = sessionsQuery(pages([]))
    mocks.calendar = { data: { days: [] }, isPending: false, isError: false, refetch: vi.fn() }
    mocks.bests = { data: { exercises: [] }, isPending: false, isError: false, refetch: vi.fn() }
    setTab("")
})

afterEach(cleanup)

describe("parseHistoryTab", () => {
    it.each([
        ["", "sessions"],
        ["?tab=calendar", "calendar"],
        ["?tab=bests", "bests"],
        ["?tab=progress", "progress"],
        ["?tab=nonsense", "sessions"],
    ])("reads %j as %s", (search, tab) => {
        expect(parseHistoryTab(search)).toBe(tab)
    })
})

describe("tabs", () => {
    it("opens on the tab in the address", () => {
        setTab("?tab=bests")
        render(<TrainingHistory />)
        expect(screen.getByRole("tab", { name: "Bests" }).getAttribute("aria-selected")).toBe("true")
        expect(screen.getByText("Your personal bests will show here after your first session.")).toBeTruthy()
    })

    it("puts the tab in the address without scrolling, and Sessions as the bare path", () => {
        render(<TrainingHistory />)

        fireEvent.click(screen.getByRole("tab", { name: "Calendar" }))
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/history?tab=calendar", { scroll: false })
        expect(screen.getByRole("tab", { name: "Calendar" }).getAttribute("aria-selected")).toBe("true")

        fireEvent.click(screen.getByRole("tab", { name: "Sessions" }))
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/history", { scroll: false })
    })

    it("Progress is the fourth tab, in ?tab=progress, showing the weekly overview", () => {
        render(<TrainingHistory />)
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Sessions", "Calendar", "Bests", "Progress"])
        expect(screen.queryByTestId("weekly-progress")).toBeNull()

        fireEvent.click(screen.getByRole("tab", { name: "Progress" }))
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/history?tab=progress", { scroll: false })
        expect(screen.getByRole("tab", { name: "Progress" }).getAttribute("aria-selected")).toBe("true")
        expect(screen.getByRole("tabpanel").getAttribute("id")).toBe("history-panel-progress")
        expect(screen.getByTestId("weekly-progress")).toBeTruthy()
    })

    it("opens on Progress from the address", () => {
        setTab("?tab=progress")
        render(<TrainingHistory />)
        expect(screen.getByRole("tab", { name: "Progress" }).getAttribute("aria-selected")).toBe("true")
        expect(screen.getByTestId("weekly-progress")).toBeTruthy()
    })
})

describe("sessions", () => {
    it("groups the sessions by month, newest first, each opening its page", () => {
        mocks.sessions = sessionsQuery(
            pages([
                session("a", "2026-12-05", { pb_count: 2 }),
                session("b", "2026-12-01"),
                session("c", "2026-11-28", { preview: ["Bench"], exercises_count: 1, stats: { highlight: null } } as never),
            ])
        )
        render(<TrainingHistory />)

        const groups = screen.getAllByRole("region")
        expect(groups.map((group) => within(group).getByRole("heading").textContent)).toEqual(["December 2026", "November 2026"])
        expect(within(groups[0]).getAllByRole("link")).toHaveLength(2)

        const first = screen.getByRole("link", { name: /Session a/ })
        expect(first.getAttribute("href")).toBe("/training/history/a")
        expect(first.textContent).toContain("Sat 5 Dec · 45 min · 320 touches")
        expect(first.textContent).toContain("Toe taps, Sole rolls +2")
        expect(first.textContent).toContain("2 new bests")

        const last = screen.getByRole("link", { name: /Session c/ })
        expect(last.textContent).toContain("Sat 28 Nov · 45 min")
        expect(last.textContent).not.toContain("touches")
        expect(last.textContent).not.toContain("+")
    })

    it("shows a row once even when it comes on two pages", () => {
        mocks.sessions = sessionsQuery({
            pages: [
                { results: [session("a", "2026-12-05")], history_limit: { hidden_count: 0 } },
                { results: [session("a", "2026-12-05"), session("b", "2026-12-04")], history_limit: { hidden_count: 0 } },
            ],
        })
        render(<TrainingHistory />)
        expect(screen.getAllByRole("link", { name: /Session a/ })).toHaveLength(1)
        expect(screen.getByRole("link", { name: /Session b/ })).toBeTruthy()
    })

    it("offers the older sessions with Pro once the list ends", () => {
        mocks.sessions = sessionsQuery(pages([session("a", "2026-12-05")], 12))
        render(<TrainingHistory />)

        expect(screen.getByText(/12 older sessions are kept safe\.\s*See your full history with Pro\./)).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "See plans" }))
        expect(mocks.upgrade).toHaveBeenCalledWith("history")
    })

    it("waits for the last page before offering them", () => {
        mocks.sessions = sessionsQuery(pages([session("a", "2026-12-05")], 12), { hasNextPage: true })
        render(<TrainingHistory />)
        expect(screen.queryByRole("button", { name: "See plans" })).toBeNull()
    })

    it("speaks of one older session", () => {
        mocks.sessions = sessionsQuery(pages([], 1))
        render(<TrainingHistory />)
        expect(screen.getByText(/1 older session is kept safe\./)).toBeTruthy()
        expect(screen.queryByText("No sessions yet.")).toBeNull()
    })

    it("invites a first session when there are none", () => {
        render(<TrainingHistory />)
        expect(screen.getByText("No sessions yet.")).toBeTruthy()
        expect(screen.getByRole("link", { name: "Start a session" }).getAttribute("href")).toBe("/training")
    })

    it("offers a retry when the list can't be read", () => {
        const refetch = vi.fn()
        mocks.sessions = sessionsQuery(undefined, { isError: true, refetch })
        render(<TrainingHistory />)
        expect(screen.getByText("Couldn't load your sessions.")).toBeTruthy()
    })
})

describe("calendar", () => {
    beforeEach(() => setTab("?tab=calendar"))

    it("draws this month Monday first, marks the active days, and totals them", () => {
        mocks.calendar = {
            ...mocks.calendar,
            data: {
                days: [
                    { date: "2026-12-01", training: 1, matches: 0 },
                    { date: "2026-12-03", training: 2, matches: 1 },
                    { date: "2026-12-05", training: 0, matches: 1 },
                ],
            },
        }
        render(<TrainingHistory />)

        expect(mocks.useCalendar).toHaveBeenLastCalledWith("2026-12")
        expect(screen.getByRole("heading", { name: "December 2026" })).toBeTruthy()
        expect(screen.getAllByRole("columnheader").map((th) => th.getAttribute("abbr"))[0]).toBe("Monday")
        // 1 December 2026 is a Tuesday: the first cell of the first row is empty.
        const firstRow = screen.getAllByRole("row")[1]
        expect(within(firstRow).getAllByRole("cell")[0].textContent).toBe("")
        expect(within(firstRow).getAllByRole("cell")[1].textContent).toBe("1")

        expect(screen.getByText("3 sessions · 2 matches")).toBeTruthy()
        expect(screen.getByRole("button", { name: "Thu 3 Dec, 2 sessions · 1 match" })).toBeTruthy()
        expect(screen.getByRole("button", { name: "Sat 5 Dec, 1 match" })).toBeTruthy()
        // An idle day isn't a button.
        expect(screen.queryByRole("button", { name: /Wed 2 Dec/ })).toBeNull()
        // Today is outlined.
        expect(screen.getByLabelText("Sun 6 Dec").getAttribute("data-today")).toBe("")
    })

    it("says what was on a tapped day, and closes on a second tap", () => {
        mocks.calendar = { ...mocks.calendar, data: { days: [{ date: "2026-12-03", training: 2, matches: 1 }] } }
        const { container } = render(<TrainingHistory />)

        const day = screen.getByRole("button", { name: /Thu 3 Dec/ })
        fireEvent.click(day)
        expect(day.getAttribute("aria-pressed")).toBe("true")
        const slot = container.querySelector("[class*=popoverSlot]") as HTMLElement
        expect(slot.textContent).toBe("Thu 3 Dec2 sessions · 1 match")

        fireEvent.click(day)
        expect(slot.textContent).toBe("")
    })

    it("goes back a month, never forward past this one", () => {
        render(<TrainingHistory />)

        const next = screen.getByRole("button", { name: "Next month" }) as HTMLButtonElement
        expect(next.disabled).toBe(true)

        fireEvent.click(screen.getByRole("button", { name: "Previous month" }))
        expect(mocks.useCalendar).toHaveBeenLastCalledWith("2026-11")
        expect(screen.getByRole("heading", { name: "November 2026" })).toBeTruthy()
        expect(next.disabled).toBe(false)

        fireEvent.click(next)
        expect(mocks.useCalendar).toHaveBeenLastCalledWith("2026-12")
    })

    it("offers a retry when the month can't be read", () => {
        mocks.calendar = { data: undefined, isPending: false, isError: true, refetch: vi.fn() }
        render(<TrainingHistory />)
        expect(screen.getByText("Couldn't load this month.")).toBeTruthy()
    })
})

describe("bests", () => {
    beforeEach(() => setTab("?tab=bests"))

    it("lists each exercise's bests, each opening the session it was set in", () => {
        mocks.bests = {
            ...mocks.bests,
            data: {
                exercises: [
                    {
                        exercise: { id: "e1", name: "Toe taps", thumb_url: null },
                        pbs: [
                            { metric: "most_count", label: "Most touches", field: "count", value: 120, side: "", bucket: null, achieved_on: "2026-11-30", session_id: "s9" },
                            { metric: "longest", label: "Longest", field: "seconds", value: 90, side: "", bucket: null, achieved_on: null, session_id: null },
                        ],
                    },
                    { exercise: { id: "e2", name: "Nothing yet", thumb_url: null }, pbs: [] },
                ],
            },
        }
        render(<TrainingHistory />)

        expect(screen.getByRole("heading", { name: "Toe taps" })).toBeTruthy()
        expect(screen.queryByRole("heading", { name: "Nothing yet" })).toBeNull()
        const link = screen.getByRole("link", { name: /Most touches/ })
        expect(link.getAttribute("href")).toBe("/training/history/s9")
        expect(link.textContent).toContain("30 Nov")
        // No session to open: plain text.
        expect(screen.getByText(/^Longest/).closest("a")).toBeNull()
    })
})
