// @vitest-environment jsdom
/**
 * The home's "Your program" card: the program's page behind its body, the
 * day line ("Week 1 · Day 3 · Ball work", the routine's name when the day has
 * no title), the bar and "2 of 12 days", and Start day handing the current day
 * to useStartSession (a day with no routine goes as unavailable). No current
 * day, no Start day.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { homeProgramSchema, type HomeProgram } from "../../types"
import ProgramHomeCard from "./ProgramHomeCard"

const mocks = vi.hoisted(() => ({ startDay: vi.fn() }))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("@/shared/components/ui", () => ({
    Button: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
        <button type="button" onClick={onClick}>
            {children}
        </button>
    ),
}))
vi.mock("../../hooks/useStartSession", () => ({
    useStartSession: () => ({ startProgramDay: mocks.startDay, startingDayId: null, dialog: null }),
}))

const program = (overrides: Record<string, unknown> = {}): HomeProgram =>
    homeProgramSchema.parse({
        program_id: "p-1",
        name: "First touch",
        status: "active",
        done_days: 2,
        total_days: 12,
        progress: 0.1667,
        current_day: { id: "d-3", week: 1, order: 3, title: "Ball work" },
        routine: { id: "r-1", name: "Ball mastery 1", estimated_minutes: 20, exercises_count: 5 },
        ...overrides,
    })

beforeEach(() => mocks.startDay.mockReset())
afterEach(cleanup)

describe("ProgramHomeCard", () => {
    it("opens the program's page, with the day, the bar and the days done", () => {
        render(<ProgramHomeCard program={program()} />)
        const link = screen.getByRole("link")
        expect(link.getAttribute("href")).toBe("/training/programs/p-1")
        expect(within(link).getByText("Your program")).toBeTruthy()
        expect(within(link).getByText("First touch")).toBeTruthy()
        expect(within(link).getByText("Week 1 · Day 3 · Ball work")).toBeTruthy()
        expect(within(link).getByRole("progressbar", { name: "2 of 12 days" }).getAttribute("aria-valuenow")).toBe("17")
        expect(screen.getByRole("region", { name: "Your program" })).toBeTruthy()
    })

    it("a day with no title is named by its routine", () => {
        render(<ProgramHomeCard program={program({ current_day: { id: "d-3", week: 2, order: 1, title: "" } })} />)
        expect(screen.getByText("Week 2 · Day 1 · Ball mastery 1")).toBeTruthy()
    })

    it("Start day trains the current day", () => {
        render(<ProgramHomeCard program={program()} />)
        fireEvent.click(screen.getByRole("button", { name: "Start day" }))
        expect(mocks.startDay).toHaveBeenCalledWith(
            { name: "First touch" },
            { id: "d-3", week: 1, order: 3, routineId: "r-1", available: true }
        )
    })

    it("a day whose routine is gone goes as unavailable (useStartSession refuses it)", () => {
        render(<ProgramHomeCard program={program({ routine: null })} />)
        fireEvent.click(screen.getByRole("button", { name: "Start day" }))
        expect(mocks.startDay).toHaveBeenCalledWith(
            { name: "First touch" },
            { id: "d-3", week: 1, order: 3, routineId: "", available: false }
        )
    })

    it("no current day, no Start day", () => {
        render(<ProgramHomeCard program={program({ current_day: null })} />)
        expect(screen.queryByRole("button", { name: "Start day" })).toBeNull()
    })
})
