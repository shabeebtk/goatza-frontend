// @vitest-environment jsdom
/**
 * An exercise's history. What this pins: loading / error / empty, each time
 * logged with its day, session name and sets (per side), and the free-history
 * footer: "{n} older sessions are kept safe" (singular for one) with "See
 * plans" closing the sheet and opening the upgrade, shown only once the last
 * page is in.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { exerciseHistorySchema } from "../../types"
import ExerciseHistorySheet from "./ExerciseHistorySheet"

const mocks = vi.hoisted(() => ({
    history: vi.fn(),
    upgrade: vi.fn(),
    close: vi.fn(),
    fetchNextPage: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("@/features/posts/hooks/useLoadMoreSentinel", () => ({ useLoadMoreSentinel: () => vi.fn() }))
vi.mock("../../hooks/useTraining", () => ({ useExerciseHistory: () => mocks.history() }))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({ title, children }: { title: string; children: (c: () => void) => ReactNode }) => (
        <div role="dialog" aria-label={title}>
            {children(mocks.close)}
        </div>
    ),
}))

const page = (hidden_count: number, results: unknown[] = []) =>
    exerciseHistorySchema.parse({ results, next_cursor: null, history_limit: { days: 30, hidden_count } })

const row = (session_id: string, local_date: string, name: string, sets: unknown[]) => ({
    session_id,
    local_date,
    name,
    sets,
})

const state = (pages: ReturnType<typeof page>[], extra: Record<string, unknown> = {}) => ({
    data: { pages },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: mocks.fetchNextPage,
    refetch: vi.fn(),
    ...extra,
})

const renderSheet = () =>
    render(
        <ExerciseHistorySheet
            exerciseId="ex-1"
            measure="reps"
            units={{ units_weight: "kg", units_distance: "metric" }}
            today="2026-12-06"
            onClose={vi.fn()}
        />
    )

beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset()
})

afterEach(cleanup)

describe("ExerciseHistorySheet", () => {
    it("loading is a busy list", () => {
        mocks.history.mockReturnValue({ ...state([]), data: undefined, isPending: true })
        const { container } = renderSheet()
        expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
    })

    it("an error offers a retry", () => {
        const refetch = vi.fn()
        mocks.history.mockReturnValue({ ...state([]), data: undefined, isError: true, refetch })
        renderSheet()
        expect(screen.getByText("Couldn't load your history.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(refetch).toHaveBeenCalledTimes(1)
    })

    it("nothing logged yet", () => {
        mocks.history.mockReturnValue(state([page(0)]))
        renderSheet()
        expect(screen.getByText("You haven't logged this exercise yet.")).toBeTruthy()
    })

    it("each time logged: its day, session name and sets per side, across pages", () => {
        mocks.history.mockReturnValue(
            state([
                page(0, [row("s1", "2026-12-06", "Morning", [{ order: 0, reps: 12 }, { order: 1, reps: 10 }])]),
                page(0, [row("s2", "2026-12-05", "", [{ order: 0, side: "left", reps: 8 }])]),
            ])
        )
        renderSheet()
        expect(screen.getByText("Today")).toBeTruthy()
        expect(screen.getByText("Morning")).toBeTruthy()
        expect(screen.getByText("12 reps")).toBeTruthy()
        expect(screen.getByText("10 reps")).toBeTruthy()
        expect(screen.getByText("Yesterday")).toBeTruthy()
        expect(screen.getByText("8 reps · L")).toBeTruthy()
    })

    it("older sessions beyond free history: the footer opens the upgrade", () => {
        mocks.history.mockReturnValue(state([page(3, [row("s1", "2026-12-06", "", [{ order: 0, reps: 12 }])])]))
        renderSheet()
        expect(screen.getByText("3 older sessions are kept safe. See your full history with Pro.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "See plans" }))
        expect(mocks.close).toHaveBeenCalledTimes(1)
        expect(mocks.upgrade).toHaveBeenCalledWith("history")
    })

    it("one hidden session reads in the singular", () => {
        mocks.history.mockReturnValue(state([page(1)]))
        renderSheet()
        expect(screen.getByText("1 older session is kept safe. See your full history with Pro.")).toBeTruthy()
    })

    it("no footer while more pages are coming, or when nothing is hidden", () => {
        mocks.history.mockReturnValue(state([page(3)], { hasNextPage: true }))
        const { unmount } = renderSheet()
        expect(screen.queryByRole("button", { name: "See plans" })).toBeNull()
        unmount()

        mocks.history.mockReturnValue(state([page(0)]))
        renderSheet()
        expect(screen.queryByRole("button", { name: "See plans" })).toBeNull()
    })

    it("a failed next page offers a retry", () => {
        mocks.history.mockReturnValue(state([page(0, [row("s1", "2026-12-06", "", [{ order: 0, reps: 1 }])])], { isFetchNextPageError: true }))
        renderSheet()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(mocks.fetchNextPage).toHaveBeenCalled()
    })
})
