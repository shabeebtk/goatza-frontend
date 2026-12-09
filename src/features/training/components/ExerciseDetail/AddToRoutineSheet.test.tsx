// @vitest-environment jsdom
/**
 * Add to routine. What this pins: the routine is read FRESH before writing (a
 * routine is written whole, so a stale copy would drop the last edit); a full
 * routine (30) toasts and writes nothing; otherwise one PATCH resends every
 * existing item and adds this exercise at the end from its defaults, then
 * "Added to {name}" and the sheet closes; a failure toasts and stays open;
 * "New routine with this exercise" leaves for the builder.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { routineDetailSchema, routineItemSchema } from "../../types"
import AddToRoutineSheet from "./AddToRoutineSheet"

const mocks = vi.hoisted(() => ({
    routines: vi.fn(),
    mutateAsync: vi.fn(),
    fetchRoutine: vi.fn(),
    toast: vi.fn(),
    close: vi.fn(),
    navigateAway: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("../../services/training.api", () => ({ fetchRoutineApi: (id: string) => mocks.fetchRoutine(id) }))
vi.mock("../../hooks/useTraining", async () => ({
    trainingKeys: (await import("../../hooks/trainingKeys")).trainingKeys,
    useRoutines: () => mocks.routines(),
    useUpdateRoutine: () => ({ mutateAsync: mocks.mutateAsync }),
}))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({ title, children }: { title: string; children: (c: () => void, n: (h: string) => void) => ReactNode }) => (
        <div role="dialog" aria-label={title}>
            {children(mocks.close, mocks.navigateAway)}
        </div>
    ),
}))

const exercise = {
    id: "ex-new",
    name: "Toe taps",
    defaults: {
        sets: 3,
        reps: null,
        seconds: 30,
        count: null,
        distance_m: null,
        attempts: null,
        weight_kg: null,
        rest_seconds: 45,
    },
}

const entry = (i: number) => ({
    id: `e${i}`,
    exercise: { id: `ex${i}`, name: `Drill ${i}`, measure: "reps" },
    sets: 2,
    reps: 10,
    rest_seconds: 60,
})

const routineWith = (count: number) =>
    routineDetailSchema.parse({ id: "r-1", name: "Ball work", items: Array.from({ length: count }, (_, i) => entry(i)) })

const listed = (exercises_count: number, name = "Ball work", id = "r-1") =>
    routineItemSchema.parse({ id, name, exercises_count })

const renderSheet = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <AddToRoutineSheet exercise={exercise} onClose={vi.fn()} />
        </QueryClientProvider>
    )

beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset()
    mocks.routines.mockReturnValue({ isPending: false, isError: false, data: [listed(2)], refetch: vi.fn() })
})

afterEach(cleanup)

describe("the list", () => {
    it("loading shows placeholders, an error a retry", () => {
        mocks.routines.mockReturnValue({ isPending: true, isError: false, data: undefined })
        const { container, unmount } = renderSheet()
        expect(container.querySelectorAll("[data-size='row']").length).toBe(2)
        unmount()

        const refetch = vi.fn()
        mocks.routines.mockReturnValue({ isPending: false, isError: true, data: undefined, refetch })
        renderSheet()
        expect(screen.getByText("Couldn't load your routines.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(refetch).toHaveBeenCalledTimes(1)
    })

    it("each routine shows its count, or Full at 30", () => {
        mocks.routines.mockReturnValue({
            isPending: false,
            isError: false,
            data: [listed(1, "One", "r-a"), listed(30, "Packed", "r-b")],
        })
        renderSheet()
        expect(screen.getByRole("button", { name: /One.*1 exercise/ })).toBeTruthy()
        expect(screen.getByRole("button", { name: /Packed.*Full/ })).toBeTruthy()
    })

    it("'New routine with this exercise' leaves for the builder", () => {
        renderSheet()
        fireEvent.click(screen.getByRole("button", { name: "New routine with this exercise" }))
        expect(mocks.navigateAway).toHaveBeenCalledWith("/training/routines/new?exercise=ex-new")
    })
})

describe("adding", () => {
    it("reads the routine fresh, resends every item and adds this one at the end", async () => {
        mocks.fetchRoutine.mockResolvedValue(routineWith(2))
        mocks.mutateAsync.mockResolvedValue({})
        renderSheet()
        fireEvent.click(screen.getByRole("button", { name: /Ball work/ }))

        await waitFor(() => expect(mocks.close).toHaveBeenCalledTimes(1))
        expect(mocks.fetchRoutine).toHaveBeenCalledWith("r-1")
        expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
        expect(mocks.mutateAsync.mock.calls[0][0]).toEqual({
            id: "r-1",
            body: {
                items: [
                    { exercise_id: "ex0", group: null, sets: 2, rest_seconds: 60, reps: 10 },
                    { exercise_id: "ex1", group: null, sets: 2, rest_seconds: 60, reps: 10 },
                    { exercise_id: "ex-new", sets: 3, rest_seconds: 45, seconds: 30 },
                ],
            },
        })
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Added to Ball work", variant: "success" })
    })

    it("a routine that is full by now toasts and writes nothing", async () => {
        mocks.fetchRoutine.mockResolvedValue(routineWith(30))
        renderSheet()
        fireEvent.click(screen.getByRole("button", { name: /Ball work/ }))

        await waitFor(() =>
            expect(mocks.toast).toHaveBeenCalledWith({ title: "This routine is full (30 exercises).", variant: "error" })
        )
        expect(mocks.mutateAsync).not.toHaveBeenCalled()
        expect(mocks.close).not.toHaveBeenCalled()
    })

    it("a failed write toasts and stays open", async () => {
        mocks.fetchRoutine.mockResolvedValue(routineWith(1))
        mocks.mutateAsync.mockRejectedValue(new Error("The server said no."))
        renderSheet()
        fireEvent.click(screen.getByRole("button", { name: /Ball work/ }))

        await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ title: "The server said no.", variant: "error" }))
        expect(mocks.close).not.toHaveBeenCalled()
        await waitFor(() =>
            expect((screen.getByRole("button", { name: /Ball work/ }) as HTMLButtonElement).disabled).toBe(false)
        )
    })

    it("one at a time: the routines are disabled while one is being added", async () => {
        let resolve: (value: unknown) => void = () => {}
        mocks.fetchRoutine.mockImplementation(() => new Promise((yes) => { resolve = yes }))
        renderSheet()
        const button = screen.getByRole("button", { name: /Ball work/ }) as HTMLButtonElement
        fireEvent.click(button)
        await waitFor(() => expect(button.disabled).toBe(true))
        expect(button.getAttribute("aria-busy")).toBe("true")
        mocks.mutateAsync.mockResolvedValue({})
        resolve(routineWith(0))
        await waitFor(() => expect(mocks.close).toHaveBeenCalled())
    })
})
