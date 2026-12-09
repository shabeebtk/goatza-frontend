// @vitest-environment jsdom
/**
 * The weekly overview. What this pins: a bar per week in both charts, on the
 * same columns (looking at a week in one shows it in both); the current week
 * outlined and labelled "This week"; the ball over a match week and its
 * legend; the tooltip's words; the range locks; the totals line; the empty
 * and limited states; the sentences and the hidden tables.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { weeklyProgressSchema, type WeeklyProgress as Weekly } from "../../types"
import { addDays } from "../../utils/localDate"
import WeeklyProgress from "./WeeklyProgress"

const mocks = vi.hoisted(() => ({
    calls: [] as number[],
    query: {} as Record<string, unknown>,
    historyDays: 90 as number | null,
    upgrade: vi.fn(),
}))

vi.mock("@iconify/react", () => ({
    Icon: ({ icon, ...rest }: { icon: string; "data-testid"?: string }) => <span data-icon={icon} data-testid={rest["data-testid"]} />,
}))
vi.mock("../../hooks/useTraining", () => ({
    useWeeklyProgress: (weeks: number) => {
        mocks.calls.push(weeks)
        return mocks.query
    },
    useTrainingCatalog: () => ({ data: { limits: { history_days: mocks.historyDays } } }),
}))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({
        units: { units_weight: "kg", units_distance: "metric" },
        timeZone: "Asia/Kolkata",
        today: "2026-12-06",
        settings: undefined,
    }),
}))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))

/** 12 Mondays, the last (30 Nov) being this week. */
const STARTS = Array.from({ length: 12 }, (_, index) => addDays("2026-11-30", (index - 11) * 7))

const weekly = (overrides: Record<string, unknown> = {}): Weekly =>
    weeklyProgressSchema.parse({
        weeks: STARTS.map((start, index) => ({
            start,
            sessions: index % 3,
            minutes: (index % 3) * 25,
            sets: 0,
            matches: index === 4 || index === 11 ? 1 : 0,
        })),
        totals: { sessions: 12, minutes: 365, active_weeks: 4 },
        range: { weeks_requested: 12, weeks_shown: 12, limited: false },
        ...overrides,
    })

const show = (data: Weekly | null = weekly(), overrides: Record<string, unknown> = {}) => {
    mocks.query = { data: data ?? undefined, isPending: false, isError: false, isPlaceholderData: false, refetch: vi.fn(), ...overrides }
    return render(<WeeklyProgress />)
}

beforeEach(() => {
    mocks.calls = []
    mocks.historyDays = 90
    mocks.upgrade.mockReset()
})

afterEach(cleanup)

describe("the charts", () => {
    it("a bar slot per week in both charts, oldest first", () => {
        show()
        expect(screen.getAllByTestId("sessions-week")).toHaveLength(12)
        expect(screen.getAllByTestId("minutes-week")).toHaveLength(12)
        expect(screen.getByRole("heading", { name: "Sessions per week" })).toBeTruthy()
        expect(screen.getByRole("heading", { name: "Minutes per week" })).toBeTruthy()
    })

    it("the current week is outlined (not another colour) and labelled This week", () => {
        show()
        const slots = screen.getAllByTestId("sessions-week")
        expect(slots[11].querySelector("[data-current]")).toBeTruthy()
        expect(slots.slice(0, 11).some((slot) => slot.querySelector("[data-current]"))).toBe(false)
        expect(screen.getAllByText("This week")).toHaveLength(2)
    })

    it("a match week carries the ball over its sessions bar; the legend says what it means", () => {
        show()
        expect(screen.getAllByTestId("match-icon")).toHaveLength(2)
        const slots = screen.getAllByTestId("sessions-week")
        expect(within(slots[4]).getByTestId("match-icon")).toBeTruthy()
        expect(screen.getAllByTestId("minutes-week").some((slot) => slot.querySelector("[data-testid='match-icon']"))).toBe(false)
        expect(screen.getByText("Match that week")).toBeTruthy()
    })

    it("no matches, no legend", () => {
        show(
            weekly({
                weeks: STARTS.map((start) => ({ start, sessions: 1, minutes: 20, sets: 0, matches: 0 })),
            })
        )
        expect(screen.queryByTestId("match-icon")).toBeNull()
        expect(screen.queryByText("Match that week")).toBeNull()
    })

    it("the totals line", () => {
        show()
        expect(screen.getByText("12 sessions · 6 h 05 min · 4 active weeks")).toBeTruthy()
    })

    it("each chart is an image with a sentence and a hidden table of every week", () => {
        show()
        expect(screen.getByRole("img", { name: /^Sessions per week over 12 weeks: 12 sessions in all, most 2 in the week of 28 Sep\./ })).toBeTruthy()
        expect(screen.getByRole("img", { name: /^Minutes per week over 12 weeks: 300 minutes in all/ })).toBeTruthy()
        const [sessions, minutes] = screen.getAllByRole("table")
        expect(within(sessions).getAllByRole("row")).toHaveLength(13)
        expect(within(sessions).getByRole("columnheader", { name: "Matches" })).toBeTruthy()
        expect(within(minutes).queryByRole("columnheader", { name: "Matches" })).toBeNull()
        expect(within(sessions).getByText("30 Nov (this week)")).toBeTruthy()
    })
})

describe("tooltips", () => {
    const layout = (element: HTMLElement) => {
        element.getBoundingClientRect = () =>
            ({ left: 0, width: 240, top: 0, height: 140, right: 240, bottom: 140, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    }

    it("a tap on a bar says the week", () => {
        show()
        const hit = screen.getByTestId("sessions-hit")
        layout(hit)
        fireEvent.click(hit, { clientX: 5 })
        expect(screen.getByRole("status").textContent).toBe("Week of 14 Sep: 0 sessions · 0 min · 0 matches")
    })

    it("the current week's tooltip says This week too", () => {
        show()
        fireEvent.click(screen.getByTestId("sessions-hit"))
        const tip = screen.getByRole("status")
        expect(within(tip).getByText("This week")).toBeTruthy()
        expect(tip.textContent).toBe("This weekWeek of 30 Nov: 2 sessions · 50 min · 1 match")
    })

    it("the week on its own line, and each fact kept whole (a line breaks after a dot)", () => {
        show()
        fireEvent.click(screen.getByTestId("sessions-hit"))
        const tip = screen.getByRole("status")
        expect(within(tip).getByText("Week of 30 Nov")).toBeTruthy()
        const facts = [...tip.querySelectorAll("span")].filter((span) => !span.querySelector("span") && span.className !== "sr-only")
        expect(facts.map((span) => span.textContent)).toEqual(["2 sessions ·", "50 min ·", "1 match"])
    })

    it("the week looked at is marked in BOTH charts; the tooltip shows in the one used", () => {
        show()
        fireEvent.keyDown(screen.getByTestId("minutes-hit"), { key: "ArrowLeft" })
        fireEvent.keyDown(screen.getByTestId("minutes-hit"), { key: "ArrowLeft" })
        const sessions = screen.getAllByTestId("sessions-week")
        const minutes = screen.getAllByTestId("minutes-week")
        expect(sessions[10].hasAttribute("data-active")).toBe(true)
        expect(minutes[10].hasAttribute("data-active")).toBe(true)
        expect(screen.getAllByRole("status")).toHaveLength(1)
        expect(screen.getByRole("status").textContent).toBe("Week of 23 Nov: 1 session · 25 min · 0 matches")
    })

    it("a tap outside closes it", () => {
        show()
        fireEvent.click(screen.getByTestId("sessions-hit"))
        expect(screen.getByRole("status")).toBeTruthy()
        fireEvent.pointerDown(document.body)
        expect(screen.queryByRole("status")).toBeNull()
    })
})

describe("ranges", () => {
    it("12 weeks first; an open range changes the query", () => {
        show()
        expect(mocks.calls[0]).toBe(12)
        expect(screen.getByRole("button", { name: "12W, 12 weeks" }).getAttribute("aria-pressed")).toBe("true")
        fireEvent.click(screen.getByRole("button", { name: "4W, 4 weeks" }))
        expect(mocks.calls[mocks.calls.length - 1]).toBe(4)
    })

    it("past the free history: lock + Pro, the sheet, and the range stays", () => {
        show()
        const locked = screen.getByRole("button", { name: "26W, 26 weeks, Pro" })
        expect(screen.getByRole("button", { name: "52W, 52 weeks, Pro" })).toBeTruthy()
        expect(locked.getAttribute("aria-haspopup")).toBe("dialog")
        fireEvent.click(locked)
        expect(mocks.upgrade).toHaveBeenCalledWith("history")
        expect(mocks.calls[mocks.calls.length - 1]).toBe(12)
    })

    it("with no limit nothing is locked", () => {
        mocks.historyDays = null
        show()
        fireEvent.click(screen.getByRole("button", { name: "52W, 52 weeks" }))
        expect(mocks.upgrade).not.toHaveBeenCalled()
        expect(mocks.calls[mocks.calls.length - 1]).toBe(52)
    })
})

describe("empty and limited", () => {
    it("no sessions yet: says where the weeks will show, no charts", () => {
        show(weekly({ totals: { sessions: 0, minutes: 0, active_weeks: 0 } }))
        expect(screen.getByText("Your weeks will show here after your first session.")).toBeTruthy()
        expect(screen.queryByTestId("sessions-week")).toBeNull()
    })

    it("a clipped range says older sessions are kept, with the way to Pro", () => {
        show(weekly({ range: { weeks_requested: 52, weeks_shown: 13, limited: true } }))
        expect(screen.getByText("Older sessions are kept. See them with Pro.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "See plans" }))
        expect(mocks.upgrade).toHaveBeenCalledWith("history")
    })

    it("a failed first load offers a retry", () => {
        show(null, { isError: true })
        expect(screen.getByText("Couldn't load your weeks.")).toBeTruthy()
    })
})
