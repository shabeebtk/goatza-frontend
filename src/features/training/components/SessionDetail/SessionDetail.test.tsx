// @vitest-environment jsdom
/**
 * One session, read: the header on the session's own clock, the numbers, the
 * exercises (circuits together, a deleted one marked, a best said in words);
 * a session past the free history is a lock with the way to Pro; one the
 * server won't serve is a sentence; Delete asks first, then goes back to the
 * history with a toast.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { SessionDetail as Detail } from "../../types"
import SessionDetail from "./SessionDetail"

const mocks = vi.hoisted(() => ({
    replace: vi.fn(),
    upgrade: vi.fn(),
    toast: vi.fn(),
    mutate: vi.fn(),
    query: {} as Record<string, unknown>,
    catalog: undefined as unknown,
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }))
vi.mock("@/shared/hooks/useSmartBack", () => ({ useSmartBack: () => vi.fn() }))
vi.mock("@/shared/hooks/useBackToClose", () => ({ whenHistorySettled: (run: () => void) => run() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
    default: (props: { open: boolean; title: string; message: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void; onCancel: () => void }) =>
        props.open ? (
            <div role="alertdialog" aria-label={props.title}>
                <p>{props.message}</p>
                <button onClick={props.onConfirm}>{props.confirmLabel}</button>
                <button onClick={props.onCancel}>{props.cancelLabel}</button>
            </div>
        ) : null,
}))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({ title, children, onClose }: { title: string; children: (close: () => void) => ReactNode; onClose: () => void }) => (
        <div role="dialog" aria-label={title}>
            {children(onClose)}
        </div>
    ),
}))
vi.mock("../TrainingShareSheet/ShareSessionButton", () => ({
    default: ({ sessionId }: { sessionId: string }) => <button data-session={sessionId}>Share</button>,
}))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({ units: { units_weight: "kg", units_distance: "metric" }, timeZone: "Asia/Kolkata", today: "2026-12-06" }),
}))
vi.mock("../../hooks/useTraining", () => ({
    useSession: () => mocks.query,
    useDeleteSession: () => ({ mutate: mocks.mutate, isPending: false }),
    useTrainingCatalog: () => ({ data: mocks.catalog }),
}))

const exercise = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    exercise: { id: `ex-${id}`, name: `Exercise ${id}`, measure: "reps", per_side: false, category_key: "strength", thumb_url: null, is_custom: false, available: true },
    name: `Exercise ${id}`,
    measure: "reps",
    per_side: false,
    order: 0,
    group: null,
    notes: "",
    sets: [
        { id: `${id}-1`, order: 0, side: "", target: null, pb_metrics: [], reps: 12, weight_kg: null, seconds: null, count: null, distance_m: null, made: null, attempts: null, rounds: null },
    ],
    ...overrides,
})

const detail = (overrides: Record<string, unknown> = {}) =>
    ({
        id: "s1",
        name: "Finishing",
        local_date: "2026-12-05",
        started_at: "2026-12-05T13:00:00Z",
        ended_at: "2026-12-05T13:45:00Z",
        duration_seconds: 2700,
        timezone: "Asia/Kolkata",
        source: "live",
        feel: 4,
        notes: "Weak foot felt better",
        routine_id: null,
        sport_id: null,
        pb_count: 1,
        stats: { highlight: { kind: "reps", value: 36 } },
        exercises: [
            exercise("a"),
            exercise("b", { group: 1 }),
            exercise("c", {
                group: 1,
                exercise: { id: "ex-c", name: "Exercise c", measure: "reps", per_side: false, category_key: "", thumb_url: null, is_custom: true, available: false },
                sets: [
                    { id: "c-1", order: 0, side: "left", target: null, pb_metrics: ["most_reps"], reps: 9, weight_kg: null, seconds: null, count: null, distance_m: null, made: null, attempts: null, rounds: null },
                ],
            }),
        ],
        ...overrides,
    }) as unknown as Detail

const loaded = (data: unknown) => ({ data, isPending: false, isError: false, error: null, refetch: vi.fn() })

beforeEach(() => {
    mocks.replace.mockReset()
    mocks.upgrade.mockReset()
    mocks.toast.mockReset()
    mocks.mutate.mockReset()
    mocks.catalog = { limits: { history_days: 90 } }
    mocks.query = loaded(detail())
})

afterEach(cleanup)

describe("reading a session", () => {
    it("says when, how long and how it felt, on the session's own clock", () => {
        render(<SessionDetail sessionId="s1" />)

        expect(screen.getByRole("heading", { level: 1, name: "Finishing" })).toBeTruthy()
        expect(screen.getByText("Sat 5 Dec · 6:30 pm · 45 min")).toBeTruthy()
        expect(screen.getByText("Felt good")).toBeTruthy()
        expect(screen.queryByText("Logged")).toBeNull()
        expect(screen.getByText("Weak foot felt better")).toBeTruthy()
    })

    it("counts the exercises, sets and bests", () => {
        const { container } = render(<SessionDetail sessionId="s1" />)
        const stats = Array.from(container.querySelectorAll("dl > div")).map((row) => row.textContent)
        expect(stats).toEqual(["Exercises3", "Sets3", "New best1", "Highlight36 reps"])
    })

    it("marks a session logged afterwards", () => {
        mocks.query = loaded(detail({ source: "logged", feel: null }))
        render(<SessionDetail sessionId="s1" />)
        expect(screen.getByText("Logged")).toBeTruthy()
        expect(screen.queryByText(/^Felt/)).toBeNull()
    })

    it("keeps a circuit together, marks a deleted exercise and says a best in words", () => {
        const { container } = render(<SessionDetail sessionId="s1" />)

        const circuit = container.querySelector("[class*=circuit]") as HTMLElement
        expect(circuit.textContent).toContain("Circuit")
        expect(circuit.querySelectorAll("article")).toHaveLength(2)
        // Scoped to the exercises: the stats row's label is "New best" too when pb_count is 1.
        const exercises = screen.getByRole("region", { name: "Exercises" })
        expect(within(exercises).getAllByText("Removed")).toHaveLength(1)
        expect(within(exercises).getAllByText("New best")).toHaveLength(1)
        expect(screen.getByText(/· Left/)).toBeTruthy()
    })

    it("shares and edits this session", () => {
        render(<SessionDetail sessionId="s1" />)
        expect(screen.getByRole("button", { name: "Share" }).getAttribute("data-session")).toBe("s1")
        expect(screen.getByRole("link", { name: "Edit" }).getAttribute("href")).toBe("/training/history/s1/edit")
    })
})

describe("deleting", () => {
    const openConfirm = () => {
        fireEvent.click(screen.getByRole("button", { name: "More options" }))
        fireEvent.click(screen.getByRole("button", { name: "Delete session" }))
    }

    it("asks first, saying what happens", () => {
        render(<SessionDetail sessionId="s1" />)
        openConfirm()

        expect(screen.getByRole("alertdialog", { name: "Delete this session?" })).toBeTruthy()
        expect(screen.getByText("Your bests and streak will be worked out again.")).toBeTruthy()
        expect(mocks.mutate).not.toHaveBeenCalled()
    })

    it("keeps it on Keep it", () => {
        render(<SessionDetail sessionId="s1" />)
        openConfirm()
        fireEvent.click(screen.getByRole("button", { name: "Keep it" }))

        expect(screen.queryByRole("alertdialog")).toBeNull()
        expect(mocks.mutate).not.toHaveBeenCalled()
    })

    it("deletes, says so and goes back to the history", () => {
        mocks.mutate.mockImplementation((_id: string, handlers: { onSuccess: () => void }) => handlers.onSuccess())
        render(<SessionDetail sessionId="s1" />)
        openConfirm()
        fireEvent.click(screen.getByRole("button", { name: "Delete" }))

        expect(mocks.mutate.mock.calls[0][0]).toBe("s1")
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Session deleted", variant: "success" })
        expect(mocks.replace).toHaveBeenCalledWith("/training/history")
    })

    it("stays and says so when the delete fails", () => {
        mocks.mutate.mockImplementation((_id: string, handlers: { onError: (error: unknown) => void }) =>
            handlers.onError({ response: { status: 500, data: {} } })
        )
        render(<SessionDetail sessionId="s1" />)
        openConfirm()
        fireEvent.click(screen.getByRole("button", { name: "Delete" }))

        expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "error" }))
        expect(mocks.replace).not.toHaveBeenCalled()
    })
})

describe("what can't be read", () => {
    it("is a lock with the way to Pro past the free history", () => {
        mocks.query = loaded({ id: "s1", locked: true, name: "Old session", local_date: "2026-06-01" })
        render(<SessionDetail sessionId="s1" />)

        expect(screen.getByText("This session is older than 90 days. See it again with Pro.")).toBeTruthy()
        expect(screen.getByText("Mon 1 Jun")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "See your full history" }))
        expect(mocks.upgrade).toHaveBeenCalledWith("history")
        expect(screen.queryByRole("link", { name: "Edit" })).toBeNull()
    })

    it("still offers Pro before the catalog says how many days", () => {
        mocks.catalog = undefined
        mocks.query = loaded({ id: "s1", locked: true, name: "Old session", local_date: "2026-06-01" })
        render(<SessionDetail sessionId="s1" />)
        expect(screen.getByText("See this session again with Pro.")).toBeTruthy()
    })

    it.each([403, 404, 410])("is one sentence when the server answers %i", (status) => {
        mocks.query = { data: undefined, isPending: false, isError: true, error: { response: { status } }, refetch: vi.fn() }
        render(<SessionDetail sessionId="s1" />)

        expect(screen.getByText("This session isn't available.")).toBeTruthy()
        expect(screen.getByRole("link", { name: "Back to history" }).getAttribute("href")).toBe("/training/history")
    })

    it("offers a retry for anything else", () => {
        mocks.query = { data: undefined, isPending: false, isError: true, error: { response: { status: 500 } }, refetch: vi.fn() }
        render(<SessionDetail sessionId="s1" />)
        expect(screen.getByText("Couldn't load this session.")).toBeTruthy()
    })

    it("holds a skeleton while it loads", () => {
        mocks.query = { data: undefined, isPending: true, isError: false, error: null, refetch: vi.fn() }
        const { container } = render(<SessionDetail sessionId="s1" />)
        expect(container.querySelector("[aria-busy=true]")).not.toBeNull()
        expect(screen.queryByRole("heading", { level: 1 })).toBeNull()
    })
})
