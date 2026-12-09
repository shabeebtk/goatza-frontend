// @vitest-environment jsdom
/**
 * /training/programs/[id]. What this pins: loading, "not available" for a
 * 404 and a retry for anything else; a day's state as an icon AND a word, a
 * removed routine, a Pro routine's badge; the current week open; starting
 * (a locked program → the upgrade sheet; following another → "Switch?" →
 * switch: true; success toasts); Start Day (the day handed to useStartSession;
 * a Pro routine → the sheet); skip (asked, then the badges when there are
 * any); leave (asked, danger); completed → when, and Start again.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AxiosError } from "axios"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { catalogSchema, programDetailSchema, type ProgramDetail as Program } from "../../types"
import ProgramDetail from "./ProgramDetail"

type Callbacks = { onSuccess?: (answer: unknown) => void; onError?: (error: unknown) => void }

const mocks = vi.hoisted(() => ({
    query: {} as Record<string, unknown>,
    startMutate: vi.fn(),
    skipMutate: vi.fn(),
    leaveMutate: vi.fn(),
    startDay: vi.fn(),
    markSeen: vi.fn(),
    upgrade: vi.fn(),
    toast: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("@/shared/components/ui", () => ({
    BackHeader: ({ title }: { title: string }) => <header>{title}</header>,
    Button: ({
        children,
        onClick,
        href,
        disabled,
    }: {
        children: ReactNode
        onClick?: () => void
        href?: string
        disabled?: boolean
    }) =>
        href ? (
            <a href={href}>{children}</a>
        ) : (
            <button type="button" onClick={onClick} disabled={disabled}>
                {children}
            </button>
        ),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
    default: (props: {
        open: boolean
        title: string
        message: string
        confirmLabel: string
        cancelLabel: string
        tone?: string
        onConfirm: () => void
        onCancel: () => void
    }) =>
        props.open ? (
            <div role="alertdialog" aria-label={props.title} data-tone={props.tone}>
                <p>{props.message}</p>
                <button type="button" onClick={props.onConfirm}>
                    {props.confirmLabel}
                </button>
                <button type="button" onClick={props.onCancel}>
                    {props.cancelLabel}
                </button>
            </div>
        ) : null,
}))
vi.mock("@/shared/hooks/useBackToClose", () => ({ whenHistorySettled: (fn: () => void) => fn() }))
vi.mock("@/features/badges/hooks/useBadges", () => ({ useMarkBadgesSeen: () => ({ mutate: mocks.markSeen }) }))
vi.mock("../../hooks/useTraining", () => ({
    useProgram: () => mocks.query,
    useTrainingCatalog: () => ({ data: catalog }),
    useStartProgram: () => ({ mutate: mocks.startMutate, isPending: false }),
    useSkipProgramDay: () => ({ mutate: mocks.skipMutate, isPending: false }),
    useLeaveProgram: () => ({ mutate: mocks.leaveMutate, isPending: false }),
}))
vi.mock("../../hooks/useStartSession", () => ({
    useStartSession: () => ({ startProgramDay: mocks.startDay, startingDayId: null, dialog: null }),
}))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({
        units: { units_weight: "kg", units_distance: "metric" },
        timeZone: "Asia/Kolkata",
        today: "2026-12-06",
        settings: { timezone: "Asia/Kolkata" },
    }),
}))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({ title, onClose, children }: { title: string; onClose: () => void; children: (close: () => void) => ReactNode }) => (
        <div role="dialog" aria-label={title}>
            {children(onClose)}
        </div>
    ),
}))

const catalog = catalogSchema.parse({
    levels: [{ key: "beginner", label: "Beginner" }],
    equipment: [{ key: "ball", name: "Ball" }],
    limits: { routines: {}, history_days: 90 },
    pro: {},
})

const day = (id: string, order: number, state: string, routine: Record<string, unknown> = {}) => ({
    id,
    order,
    title: order === 3 ? "Ball work" : "",
    notes: "",
    routine: { id: `r-${id}`, name: `Routine ${id}`, estimated_minutes: 20, exercises_count: 5, ...routine },
    state,
})

const enrollment = (overrides: Record<string, unknown> = {}) => ({
    program_id: "p-1",
    name: "First touch",
    status: "active",
    done_days: 2,
    total_days: 12,
    progress: 0.1667,
    current_day: { id: "d3", week: 1, order: 3, title: "Ball work" },
    ...overrides,
})

const program = (overrides: Record<string, unknown> = {}): Program =>
    programDetailSchema.parse({
        id: "p-1",
        name: "First touch",
        summary: "Four weeks of touches.",
        description: "Para one.\n\nPara two.",
        level: "beginner",
        weeks_count: 2,
        days_count: 6,
        days_per_week: 3,
        estimated_minutes: 25,
        equipment: ["ball"],
        weeks: [
            {
                number: 1,
                title: "Basics",
                days: [day("d1", 1, "done"), day("d2", 2, "skipped"), day("d3", 3, "current")],
            },
            {
                number: 2,
                title: "",
                days: [
                    day("d4", 1, "upcoming", { available: false }),
                    day("d5", 2, "upcoming", { locked: true }),
                    day("d6", 3, "upcoming"),
                ],
            },
        ],
        ...overrides,
    })

const loaded = (data: Program) => {
    mocks.query = { data, isPending: false, isError: false, error: null, refetch: vi.fn() }
    return render(<ProgramDetail programId="p-1" />)
}

const axiosError = (status: number, data: Record<string, unknown> = {}) =>
    new AxiosError("refused", "ERR_BAD_REQUEST", undefined, undefined, { status, data: { data } } as never)

/** A mutation that answers the way the test says. */
const answers = (mock: ReturnType<typeof vi.fn>, outcome: { success?: unknown; error?: unknown }) =>
    mock.mockImplementation((_vars: unknown, callbacks: Callbacks = {}) => {
        if ("error" in outcome) callbacks.onError?.(outcome.error)
        else callbacks.onSuccess?.(outcome.success)
    })

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))

beforeEach(() => {
    for (const mock of [mocks.startMutate, mocks.skipMutate, mocks.leaveMutate, mocks.startDay, mocks.markSeen, mocks.upgrade, mocks.toast]) {
        mock.mockReset()
    }
})

afterEach(cleanup)

describe("loading and errors", () => {
    it("loading is busy", () => {
        mocks.query = { data: undefined, isPending: true, isError: false, error: null, refetch: vi.fn() }
        const { container } = render(<ProgramDetail programId="p-1" />)
        expect(container.querySelector("[aria-busy='true']")).toBeTruthy()
    })

    it("a 404 is 'not available' with the way to every program", () => {
        mocks.query = { data: undefined, isPending: false, isError: true, error: axiosError(404), refetch: vi.fn() }
        render(<ProgramDetail programId="p-1" />)
        expect(screen.getByText("This program isn't available.")).toBeTruthy()
        expect(screen.getByRole("link", { name: "See all programs" }).getAttribute("href")).toBe("/training/programs")
    })

    it("anything else is a retry", () => {
        mocks.query = { data: undefined, isPending: false, isError: true, error: axiosError(500), refetch: vi.fn() }
        render(<ProgramDetail programId="p-1" />)
        expect(screen.getByText("Couldn't load this program.")).toBeTruthy()
    })
})

describe("the page", () => {
    it("says what the program is: tags, summary, the description's paragraphs", () => {
        loaded(program())
        expect(screen.getByRole("heading", { level: 1, name: "First touch" })).toBeTruthy()
        const tags = screen.getByRole("list", { name: "About this program" })
        expect(within(tags).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
            "Beginner",
            "2 weeks",
            "3 days a week",
            "~25 min a day",
            "Ball",
        ])
        expect(screen.getByText("Four weeks of touches.")).toBeTruthy()
        expect(screen.getByText("Para one.")).toBeTruthy()
        expect(screen.getByText("Para two.")).toBeTruthy()
    })

    it("each day's state is an icon AND a word", () => {
        loaded(program({ enrollment: enrollment() }))
        fireEvent.click(screen.getByRole("button", { name: /Week 2/ }))
        const rows = screen.getAllByRole("listitem").filter((li) => li.getAttribute("data-state"))
        expect(rows).toHaveLength(6)
        const states = rows.map((li) => [li.getAttribute("data-state"), within(li).getByText(/Done|Skipped|Today's day|Upcoming/).textContent])
        expect(states.slice(0, 3)).toEqual([
            ["done", "Done"],
            ["skipped", "Skipped"],
            ["current", "Today's day"],
        ])
        expect(rows[0].querySelector("[data-icon='mdi:check-circle']")).toBeTruthy()
        expect(rows[1].querySelector("[data-icon='mdi:debug-step-over']")).toBeTruthy()
        expect(rows[2].querySelector("[data-icon='mdi:circle-slice-8']")).toBeTruthy()
        expect(within(rows[3]).getByText("Upcoming")).toBeTruthy()
    })

    it("a day links to its routine; a removed one says so and links nowhere; a Pro one has the badge", () => {
        loaded(program({ enrollment: enrollment() }))
        expect(screen.getByRole("link", { name: /Day 3 · Ball work/ }).getAttribute("href")).toBe("/training/routines/r-d3")
        fireEvent.click(screen.getByRole("button", { name: /Week 2/ }))
        expect(screen.getByText("Removed")).toBeTruthy()
        expect(screen.queryByRole("link", { name: /Routine d4/ })).toBeNull()
        const pro = screen.getByRole("link", { name: /Routine d5/ })
        expect(within(pro).getByRole("img", { name: "Goatza Pro" })).toBeTruthy()
    })

    it("the current week is open, the others closed until tapped", () => {
        loaded(program({ enrollment: enrollment() }))
        const week1 = screen.getByRole("button", { name: /Week 1 · Basics/ })
        const week2 = screen.getByRole("button", { name: /Week 2/ })
        expect(week1.getAttribute("aria-expanded")).toBe("true")
        expect(week2.getAttribute("aria-expanded")).toBe("false")
        expect(within(week1).getByText("2/3")).toBeTruthy()
        fireEvent.click(week2)
        expect(week2.getAttribute("aria-expanded")).toBe("true")
    })
})

describe("starting the program", () => {
    it("Start program starts it and says so", () => {
        answers(mocks.startMutate, { success: {} })
        loaded(program())
        click("Start program")
        expect(mocks.startMutate.mock.calls[0][0]).toEqual({ id: "p-1", switch: false })
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Program started", variant: "success" })
    })

    it("a locked program opens the upgrade sheet and asks the server nothing", () => {
        loaded(program({ locked: true, access: "pro" }))
        click("Start program")
        expect(mocks.upgrade).toHaveBeenCalledWith("library")
        expect(mocks.startMutate).not.toHaveBeenCalled()
    })

    it("following another: Switch? — Switch starts this one with switch: true", () => {
        answers(mocks.startMutate, { error: axiosError(409, { code: "program_active", active_program: { id: "p-9", name: "Weak foot" } }) })
        loaded(program())
        click("Start program")
        const dialog = screen.getByRole("alertdialog", { name: "You're following Weak foot." })
        expect(within(dialog).getByText("Switch to First touch? Your progress there is kept.")).toBeTruthy()
        expect(mocks.toast).not.toHaveBeenCalled()

        answers(mocks.startMutate, { success: {} })
        fireEvent.click(within(dialog).getByRole("button", { name: "Switch" }))
        expect(mocks.startMutate.mock.calls[1][0]).toEqual({ id: "p-1", switch: true })
        expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    it("Keep current changes nothing", () => {
        answers(mocks.startMutate, { error: axiosError(409, { code: "program_active", active_program: { id: "p-9", name: "Weak foot" } }) })
        loaded(program())
        click("Start program")
        click("Keep current")
        expect(screen.queryByRole("alertdialog")).toBeNull()
        expect(mocks.startMutate).toHaveBeenCalledTimes(1)
    })

    it("another failure toasts", () => {
        answers(mocks.startMutate, { error: axiosError(500) })
        loaded(program())
        click("Start program")
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Couldn't start this program.", variant: "error" })
    })
})

describe("following it", () => {
    it("shows the progress and what's next", () => {
        loaded(program({ enrollment: enrollment() }))
        expect(screen.getByRole("heading", { name: "Your progress" })).toBeTruthy()
        expect(screen.getByRole("progressbar", { name: "2 of 12 days" })).toBeTruthy()
        expect(screen.getByText("Up next")).toBeTruthy()
        expect(screen.getByText("Week 1 · Day 3: Ball work", { exact: false })).toBeTruthy()
    })

    it("Start Day hands the day and its routine to the live session", () => {
        loaded(program({ enrollment: enrollment() }))
        click("Start Day 3: Ball work")
        expect(mocks.startDay).toHaveBeenCalledWith(
            { name: "First touch" },
            { id: "d3", week: 1, order: 3, routineId: "r-d3", available: true }
        )
    })

    it("a day whose routine is Pro opens the upgrade sheet instead", () => {
        loaded(
            program({
                enrollment: enrollment(),
                weeks: [{ number: 1, title: "Basics", days: [day("d3", 3, "current", { locked: true })] }],
            })
        )
        click("Start Day 3: Ball work")
        expect(mocks.upgrade).toHaveBeenCalledWith("library")
        expect(mocks.startDay).not.toHaveBeenCalled()
    })

    it("skip: asked first, then skipped", () => {
        answers(mocks.skipMutate, { success: { summary: { completed: false }, new_badges: [] } })
        loaded(program({ enrollment: enrollment() }))
        click("Program options")
        click("Skip this day")
        const dialog = screen.getByRole("alertdialog", { name: "Skip Week 1 · Day 3?" })
        expect(within(dialog).getByText("You can still train it as a normal session.")).toBeTruthy()
        expect(mocks.skipMutate).not.toHaveBeenCalled()
        fireEvent.click(within(dialog).getByRole("button", { name: "Skip day" }))
        expect(mocks.skipMutate.mock.calls[0][0]).toBe("p-1")
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Day skipped", variant: "success" })
        expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    it("a skip that finishes it says Program complete!", () => {
        answers(mocks.skipMutate, { success: { summary: { completed: true }, new_badges: [] } })
        loaded(program({ enrollment: enrollment() }))
        click("Program options")
        click("Skip this day")
        click("Skip day")
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Program complete!", variant: "success" })
    })

    it("a skip that earned badges toasts them and marks them seen", () => {
        answers(mocks.skipMutate, {
            success: { summary: { completed: true }, new_badges: [{ key: "committed", name: "Committed", tier: "bronze" }] },
        })
        loaded(program({ enrollment: enrollment() }))
        click("Program options")
        click("Skip this day")
        click("Skip day")
        expect(mocks.toast).toHaveBeenCalledWith({
            title: "Badge earned: Committed · Bronze",
            message: "Program complete",
            variant: "success",
        })
        expect(mocks.markSeen).toHaveBeenCalledWith(["committed"])
    })

    it("leave: asked first (danger), then left", () => {
        answers(mocks.leaveMutate, { success: {} })
        loaded(program({ enrollment: enrollment() }))
        click("Program options")
        fireEvent.click(within(screen.getByRole("dialog", { name: "First touch" })).getByRole("button", { name: "Leave program" }))
        const dialog = screen.getByRole("alertdialog", { name: "Leave First touch?" })
        expect(dialog.getAttribute("data-tone")).toBe("danger")
        expect(within(dialog).getByText("Starting it again later begins from Day 1.")).toBeTruthy()
        fireEvent.click(within(dialog).getByRole("button", { name: "Leave program" }))
        expect(mocks.leaveMutate.mock.calls[0][0]).toBe("p-1")
        expect(mocks.toast).toHaveBeenCalledWith({ title: "You left First touch", variant: "success" })
    })
})

describe("completed", () => {
    it("says when, and Start again starts it over", () => {
        answers(mocks.startMutate, { success: {} })
        loaded(
            program({
                enrollment: enrollment({
                    status: "completed",
                    done_days: 12,
                    progress: 1,
                    current_day: null,
                    completed_at: "2026-03-12T10:00:00Z",
                }),
            })
        )
        expect(screen.getByText("Completed 12 Mar")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Program options" })).toBeNull()
        click("Start again")
        expect(mocks.startMutate.mock.calls[0][0]).toEqual({ id: "p-1", switch: false })
    })
})
