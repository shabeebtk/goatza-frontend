// @vitest-environment jsdom
/**
 * /training/exercises/[id]. What this pins: loading, "not available" for a
 * 404 vs a retry for anything else; an open drill shows its media, tags,
 * "You log", steps, tips, mistakes, the player's bests and last time (or a
 * suggested target); a Pro drill the player can't open shows the lock and the
 * upgrade, never the steps, bests or actions; Add to routine / Start now; the
 * progress chart under the bests (told whether the drill was ever logged, never
 * on a locked drill); and the player's own drill's Edit / Delete.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { AxiosError } from "axios"

import { catalogSchema, exerciseDetailSchema } from "../../types"
import ExerciseDetail from "./ExerciseDetail"

const mocks = vi.hoisted(() => ({
    query: vi.fn(),
    removeMutate: vi.fn(),
    replace: vi.fn(),
    toast: vi.fn(),
    upgrade: vi.fn(),
    startWithExercises: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn(), replace: mocks.replace, back: vi.fn() }),
    usePathname: () => "/training/exercises/ex-1",
}))
vi.mock("@/shared/components/ui", () => ({
    BackHeader: ({ title }: { title: string }) => <header>{title}</header>,
    Button: ({ children, onClick, href }: { children: ReactNode; onClick?: () => void; href?: string }) =>
        href ? (
            <a href={href}>{children}</a>
        ) : (
            <button type="button" onClick={onClick}>
                {children}
            </button>
        ),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
    default: ({
        open,
        title,
        confirmLabel,
        onConfirm,
        onCancel,
    }: {
        open: boolean
        title: string
        confirmLabel: string
        onConfirm: () => void
        onCancel: () => void
    }) =>
        open ? (
            <div role="alertdialog" aria-label={title}>
                <button type="button" onClick={onConfirm}>
                    {confirmLabel}
                </button>
                <button type="button" onClick={onCancel}>
                    Cancel
                </button>
            </div>
        ) : null,
}))
vi.mock("@/shared/hooks/useBackToClose", () => ({ whenHistorySettled: (fn: () => void) => fn() }))
vi.mock("../../hooks/useTraining", () => ({
    useExercise: () => mocks.query(),
    useTrainingCatalog: () => ({ data: catalog }),
    useDeleteExercise: () => ({ mutate: mocks.removeMutate, isPending: false }),
}))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({ units: { units_weight: "kg", units_distance: "metric" }, today: "2026-12-06" }),
}))
vi.mock("../../hooks/useStartSession", () => ({
    useStartSession: () => ({ startWithExercises: mocks.startWithExercises, dialog: null }),
}))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("../ExerciseMediaPlayer/ExerciseMediaPlayer", () => ({
    default: ({ name }: { name: string }) => <div data-testid="media">{name}</div>,
}))
vi.mock("../CustomExerciseSheet/CustomExerciseSheet", () => ({
    default: ({ exercise }: { exercise: { name: string } }) => <div data-testid="edit-sheet">{exercise.name}</div>,
}))
vi.mock("./AddToRoutineSheet", () => ({ default: () => <div data-testid="routine-sheet" /> }))
vi.mock("../ExerciseProgress/ExerciseProgress", () => ({
    default: ({ exercise, logged }: { exercise: { id: string }; logged: boolean }) => (
        <div data-testid="progress" data-logged={String(logged)}>
            {exercise.id}
        </div>
    ),
}))
vi.mock("./ExerciseHistorySheet", () => ({
    default: ({ exerciseId }: { exerciseId: string }) => <div data-testid="history-sheet">{exerciseId}</div>,
}))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({ title, onClose, children }: { title: string; onClose: () => void; children: (c: () => void) => ReactNode }) => (
        <div role="dialog" aria-label={title}>
            {children(onClose)}
        </div>
    ),
}))

const catalog = catalogSchema.parse({
    measures: [{ key: "reps", label: "Reps", fields: [] }],
    levels: [{ key: "beginner", label: "Beginner" }],
    spaces: [{ key: "small", label: "Small space" }],
    equipment: [{ key: "ball", name: "Ball" }],
    limits: { routines: {}, history_days: null },
    pro: {},
})

const detail = (overrides: Record<string, unknown> = {}) =>
    exerciseDetailSchema.parse({
        id: "ex-1",
        name: "Toe taps",
        category: { key: "ball", name: "Ball mastery" },
        level: "beginner",
        measure: "reps",
        per_side: true,
        spaces: ["small"],
        equipment: ["ball"],
        needs_partner: true,
        defaults: { sets: 3, reps: 10 },
        summary: "Quick feet on the ball.",
        steps: ["Stand over the ball", "Tap with each sole"],
        cues: ["Stay on your toes"],
        mistakes: ["Looking down"],
        media: [],
        pbs: [{ metric: "max_reps", label: "Most reps", field: "reps", value: 40, side: "left" }],
        last: {
            session_id: "s-1",
            local_date: "2026-12-05",
            sets: [
                { order: 0, side: "left", reps: 30 },
                { order: 1, side: "right", reps: 28 },
            ],
        },
        easier: { id: "ex-0", name: "Ball rolls" },
        ...overrides,
    })

const loaded = (overrides: Record<string, unknown> = {}) =>
    mocks.query.mockReturnValue({ data: detail(overrides), isPending: false, isError: false, error: null, refetch: vi.fn() })

/** The innermost element whose whole text is `content` (text split across nodes). */
const text = (content: string) => (_: string, el: Element | null) =>
    el?.textContent === content && ![...el.children].some((child) => child.textContent === content)

beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset()
})

afterEach(cleanup)

describe("loading and errors", () => {
    it("loading is a busy skeleton", () => {
        mocks.query.mockReturnValue({ data: undefined, isPending: true, isError: false, error: null })
        const { container } = render(<ExerciseDetail exerciseId="ex-1" />)
        expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
    })

    it("a 404 is 'not available' with a way back to the library", () => {
        const error = new AxiosError("x", "ERR_BAD_REQUEST", undefined, {}, { status: 404, data: {} } as never)
        mocks.query.mockReturnValue({ data: undefined, isPending: false, isError: true, error, refetch: vi.fn() })
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByText("This exercise isn't available.")).toBeTruthy()
        expect(screen.getByRole("link", { name: "Browse the library" }).getAttribute("href")).toBe("/training/library")
        expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
    })

    it("anything else is a retry", () => {
        const refetch = vi.fn()
        const error = new AxiosError("Network Error", "ERR_NETWORK")
        mocks.query.mockReturnValue({ data: undefined, isPending: false, isError: true, error, refetch })
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByText("You're offline. Try again when you're back online.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(refetch).toHaveBeenCalledTimes(1)
    })
})

describe("an open drill", () => {
    it("shows its media, tags and what you log", () => {
        loaded()
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByTestId("media").textContent).toBe("Toe taps")
        const tags = screen.getByRole("list", { name: "Tags" })
        expect([...tags.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
            "Ball mastery",
            "Beginner",
            "Small space",
            "Ball",
            "Partner",
        ])
        expect(screen.getByText("Reps, each side (e.g. 10 reps)")).toBeTruthy()
    })

    it("shows how to, tips and mistakes", () => {
        loaded()
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByText("Quick feet on the ball.")).toBeTruthy()
        expect(screen.getByText("Tap with each sole")).toBeTruthy()
        expect(screen.getByText("Stay on your toes")).toBeTruthy()
        expect(screen.getByText("Looking down")).toBeTruthy()
        expect(screen.getByRole("link", { name: /Ball rolls/ }).getAttribute("href")).toBe("/training/exercises/ex-0")
    })

    it("shows the player's bests and last time, per side", () => {
        loaded()
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByText(text("Most reps · 40 reps · Left"))).toBeTruthy()
        expect(screen.getByText("Yesterday")).toBeTruthy()
        expect(screen.getByText(text("30 reps · L"))).toBeTruthy()
        expect(screen.getByText(text("28 reps · R"))).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "See history" }))
        expect(screen.getByTestId("history-sheet").textContent).toBe("ex-1")
    })

    it("shows the drill's progress right after its bests", () => {
        loaded()
        render(<ExerciseDetail exerciseId="ex-1" />)
        const progress = screen.getByTestId("progress")
        expect(progress.textContent).toBe("ex-1")
        expect(progress.getAttribute("data-logged")).toBe("true")
        const bests = screen.getByRole("heading", { name: "Your bests" }).closest("section") as HTMLElement
        expect(bests.nextElementSibling).toBe(progress)
    })

    it("never logged: a suggested target and no history link", () => {
        loaded({ last: null, pbs: [] })
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByText("Not logged yet. Suggested: 3 × 10 reps.")).toBeTruthy()
        expect(screen.getByText("Log it once and your bests show up here.")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "See history" })).toBeNull()
        expect(screen.getByTestId("progress").getAttribute("data-logged")).toBe("false")
    })

    it("Add to routine opens the sheet; Start now starts with this drill", () => {
        loaded()
        render(<ExerciseDetail exerciseId="ex-1" />)
        fireEvent.click(screen.getByRole("button", { name: "Add to routine" }))
        expect(screen.getByTestId("routine-sheet")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Start now" }))
        expect(mocks.startWithExercises).toHaveBeenCalledTimes(1)
        expect(mocks.startWithExercises.mock.calls[0][0][0].id).toBe("ex-1")
    })
})

describe("a locked Pro drill", () => {
    it("shows the lock and the upgrade, never the steps, bests or actions", () => {
        loaded({ locked: true })
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByText(text("PRO Pro drill"))).toBeTruthy()
        expect(screen.queryByTestId("media")).toBeNull()
        expect(screen.queryByText("Tap with each sole")).toBeNull()
        expect(screen.queryByText("Your bests")).toBeNull()
        expect(screen.queryByText("Last time")).toBeNull()
        expect(screen.queryByTestId("progress")).toBeNull()
        expect(screen.queryByRole("button", { name: "Add to routine" })).toBeNull()
        expect(screen.queryByRole("button", { name: "Start now" })).toBeNull()
        // The summary still says what it is.
        expect(screen.getByText("Quick feet on the ball.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Unlock Pro drills" }))
        expect(mocks.upgrade).toHaveBeenCalledWith("library")
    })
})

describe("the player's own drill", () => {
    it("only a custom drill has the options menu", () => {
        loaded()
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.queryByRole("button", { name: "Exercise options" })).toBeNull()
        expect(screen.queryByText("Your exercise")).toBeNull()
    })

    it("Edit opens the edit sheet", () => {
        loaded({ is_custom: true })
        render(<ExerciseDetail exerciseId="ex-1" />)
        expect(screen.getByText("Your exercise")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Exercise options" }))
        fireEvent.click(screen.getByRole("button", { name: "Edit" }))
        expect(screen.getByTestId("edit-sheet").textContent).toBe("Toe taps")
    })

    it("Delete asks first, then deletes, toasts and leaves for the library", () => {
        loaded({ is_custom: true })
        render(<ExerciseDetail exerciseId="ex-1" />)
        fireEvent.click(screen.getByRole("button", { name: "Exercise options" }))
        fireEvent.click(screen.getByRole("button", { name: "Delete" }))
        expect(screen.getByRole("alertdialog", { name: "Delete this exercise?" })).toBeTruthy()
        expect(mocks.removeMutate).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole("button", { name: "Delete" }))
        expect(mocks.removeMutate).toHaveBeenCalledTimes(1)
        const [id, handlers] = mocks.removeMutate.mock.calls[0]
        expect(id).toBe("ex-1")
        act(() => handlers.onSuccess())
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Exercise deleted", variant: "success" })
        expect(mocks.replace).toHaveBeenCalledWith("/training/library")
    })

    it("a failed delete toasts the error and stays", () => {
        loaded({ is_custom: true })
        render(<ExerciseDetail exerciseId="ex-1" />)
        fireEvent.click(screen.getByRole("button", { name: "Exercise options" }))
        fireEvent.click(screen.getByRole("button", { name: "Delete" }))
        fireEvent.click(screen.getByRole("button", { name: "Delete" }))
        act(() => mocks.removeMutate.mock.calls[0][1].onError(new Error("Server said no.")))
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Server said no.", variant: "error" })
        expect(mocks.replace).not.toHaveBeenCalled()
    })
})
