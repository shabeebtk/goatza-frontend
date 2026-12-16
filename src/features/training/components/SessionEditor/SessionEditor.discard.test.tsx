// @vitest-environment jsdom
/**
 * "Discard changes?" on a new log, with the REAL history underneath: the
 * sheet, its history entry and the editor's own guard are not mocked, because
 * the bug was in how they meet. The exercise picker hands over its exercises
 * and walks back through its entry in one tap; the log is dirty from that
 * moment, and a guard that reserved its entry at once had the picker's back
 * land on it, so the first exercise added asked "Discard changes?".
 *
 * jsdom keeps ONE history for the file and answers back() asynchronously, so
 * every close is waited for.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { OVERLAY_STATE_KEY } from "@/shared/hooks/useBackToClose"
import { useAuthStore } from "@/store/auth.store"
import type { ExerciseItem } from "../../types"
import SessionEditor from "./SessionEditor"

const mocks = vi.hoisted(() => ({ back: vi.fn(), replace: vi.fn() }))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: mocks.back }) }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: vi.fn() }) }))
vi.mock("@/shared/hooks/useSmartBack", () => ({ hasInAppHistory: () => false }))
vi.mock("@/shared/components/ui/Select/Select", () => ({ default: () => null }))
vi.mock("@/features/badges/hooks/useBadges", () => ({ useMarkBadgesSeen: () => ({ mutate: vi.fn() }) }))
vi.mock("../SessionDone/SessionDone", () => ({ default: () => null }))
vi.mock("../TrainingShareSheet/ShareSessionButton", () => ({ default: () => null }))
vi.mock("../../store/outboxSync", () => ({ sendNow: vi.fn() }))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({ units: { units_weight: "kg", units_distance: "metric" }, timeZone: "Asia/Kolkata", today: "2026-12-06", settings: undefined }),
}))
vi.mock("../../hooks/useTraining", () => ({
    trainingKeys: { routine: (id: string) => ["training", "routine", id] },
    useSession: () => ({ data: undefined, isPending: false, isError: false, error: null, refetch: vi.fn() }),
    useTrainingCatalog: () => ({ data: { measures: [] } }),
    useUpdateSession: () => ({ mutate: vi.fn(), isPending: false }),
    useRoutines: () => ({ data: [], isPending: false }),
    useTrainingHome: () => ({ data: undefined }),
}))

// The picker's list is not what is tested; its sheet and its "Add" are, so they
// are the real sheet and the real order: hand over, then close, in one tap.
vi.mock("../ExercisePicker/ExercisePicker", async () => {
    const { default: TrainingSheet } = await vi.importActual<typeof import("../TrainingSheet/TrainingSheet")>("../TrainingSheet/TrainingSheet")
    return {
        default: ({ onPick, onClose }: { onPick: (items: ExerciseItem[]) => void; onClose: () => void }) => (
            <TrainingSheet
                title="Add exercises"
                onClose={onClose}
                size="full"
                footer={(close) => (
                    <button
                        onClick={() => {
                            onPick([PUSH_UPS])
                            close()
                        }}
                    >
                        Add 1
                    </button>
                )}
            >
                {() => null}
            </TrainingSheet>
        ),
    }
})

const PUSH_UPS = {
    id: "ex-1",
    name: "Push-ups",
    measure: "reps",
    per_side: false,
    category: { key: "strength", name: "Strength", icon: "" },
    defaults: { sets: 3 },
} as unknown as ExerciseItem

const depth = () => (window.history.state?.[OVERLAY_STATE_KEY]?.depth as number | undefined) ?? 0
const discard = () => screen.queryByRole("alertdialog", { name: "Discard changes?" })
/** Long enough for a back() on its way to land and for anything it wakes. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 120)))

const renderLog = () =>
    render(
        <QueryClientProvider client={new QueryClient()}>
            <SessionEditor mode="log" />
        </QueryClientProvider>
    )

async function addTheFirstExercise() {
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }))
    await waitFor(() => expect(depth()).toBe(1))
    fireEvent.click(screen.getByRole("button", { name: "Add 1" }))
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add exercises" })).toBeNull())
    await settle()
}

beforeEach(() => {
    mocks.back.mockReset()
    mocks.replace.mockReset()
    useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(async () => {
    cleanup()
    await settle()
    window.history.replaceState(null, "")
})

describe("Discard changes?", () => {
    it("is not asked when the first exercise is added to a clean log", async () => {
        renderLog()
        await addTheFirstExercise()

        expect(screen.getByText("Push-ups")).toBeTruthy()
        expect(discard()).toBeNull()
        expect(mocks.replace).not.toHaveBeenCalled()
        // The picker's entry is gone and the log's own is there, so the next
        // back press is the log's to answer.
        expect(depth()).toBe(1)
    })

    it("is asked by a back press on a log with something in it, again after Keep editing", async () => {
        renderLog()
        await addTheFirstExercise()

        act(() => window.history.back())
        await waitFor(() => expect(discard()).not.toBeNull())
        expect(screen.getByText("Push-ups")).toBeTruthy()

        fireEvent.click(screen.getByRole("button", { name: "Keep editing" }))
        await waitFor(() => expect(discard()).toBeNull())
        await settle()

        act(() => window.history.back())
        await waitFor(() => expect(discard()).not.toBeNull())
        expect(mocks.replace).not.toHaveBeenCalled()
    })

    it("is asked after typing too, with no sheet involved", async () => {
        renderLog()
        fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "30" } })
        await waitFor(() => expect(depth()).toBe(1))

        act(() => window.history.back())

        await waitFor(() => expect(discard()).not.toBeNull())
    })
})
