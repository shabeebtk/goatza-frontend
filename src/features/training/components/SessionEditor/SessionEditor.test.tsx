// @vitest-environment jsdom
/**
 * The session editor in edit mode: a saved session can be made longer and
 * its start moved (the server then sets ended_at = start + duration). The
 * start time is offered on an edit too, read in the session's own zone;
 * started_at goes out only when the date or time was changed, so the
 * 15-minute rounding never moves a start nobody touched; a start later than
 * now is refused before anything is sent. After the save: one toast, which
 * names the badge an edit earned ("+N more"), and those badges marked seen;
 * a challenge the edit completed adds "Challenge complete: {name}" to it, or
 * is the toast's title when no badge came with it.
 *
 * A new log while a program is followed: "Count this as Week 1 · Day 3: …"
 * (off by default) sends that day's program_day_id, and "Fill from this day's
 * routine" fills the session from the day's routine.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import { useOutboxStore } from "../../store/outbox.store"
import { homeProgramSchema, type HomeProgram, type RoutineDetail, type SessionDetail } from "../../types"
import SessionEditor from "./SessionEditor"

const mocks = vi.hoisted(() => ({
    mutate: vi.fn(),
    toast: vi.fn(),
    markSeen: vi.fn(),
    navigate: vi.fn(),
    session: undefined as unknown,
    program: null as unknown,
    sendNow: vi.fn(),
    fetchRoutine: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }) }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/hooks/useBackToClose", () => ({ navigateAwayFromOverlays: mocks.navigate }))
vi.mock("@/shared/hooks/useGuardedBack", () => ({ useGuardedBack: () => ({ guard: null, close: vi.fn() }) }))
vi.mock("@/shared/hooks/useSmartBack", () => ({ hasInAppHistory: () => false }))
vi.mock("@/shared/utils/settleViewport", () => ({ settleViewport: async () => {} }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({ default: () => null }))
vi.mock("@/shared/components/ui/Select/Select", () => ({
    default: (props: { label: string; options: { value: string; label: string }[]; value: string; error?: string; onChange: (value: string) => void }) => (
        <div>
            <select aria-label={props.label} value={props.value} onChange={(event) => props.onChange(event.target.value)}>
                {props.options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            {props.error && <span>{props.error}</span>}
        </div>
    ),
}))
vi.mock("@/features/badges/hooks/useBadges", () => ({ useMarkBadgesSeen: () => ({ mutate: mocks.markSeen }) }))
vi.mock("../ExercisePicker/ExercisePicker", () => ({ default: () => null }))
vi.mock("../SessionDone/SessionDone", () => ({ default: () => <p>Done</p> }))
vi.mock("../TrainingShareSheet/ShareSessionButton", () => ({ default: () => null }))
vi.mock("../TrainingSheet/TrainingSheet", () => ({ default: ({ children }: { children: () => ReactNode }) => <div>{children()}</div> }))
vi.mock("../../store/outboxSync", () => ({ sendNow: (...args: unknown[]) => mocks.sendNow(...args) }))
vi.mock("../../services/training.api", () => ({ fetchRoutineApi: (id: string) => mocks.fetchRoutine(id) }))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({ units: { units_weight: "kg", units_distance: "metric" }, timeZone: "Asia/Kolkata", today: "2026-12-06", settings: undefined }),
}))
vi.mock("../../hooks/useTraining", () => ({
    trainingKeys: { routine: (id: string) => ["training", "routine", id] },
    useSession: () => ({ data: mocks.session, isPending: false, isError: false, error: null, refetch: vi.fn() }),
    useTrainingCatalog: () => ({ data: { measures: [] } }),
    useUpdateSession: () => ({ mutate: mocks.mutate, isPending: false }),
    useRoutines: () => ({ data: [], isPending: false }),
    useTrainingHome: () => ({ data: mocks.program ? { program: mocks.program } : undefined }),
}))

// jsdom has no scrollIntoView, and a refused save scrolls to its first error on a frame
// that can land in a later test.
Element.prototype.scrollIntoView = () => {}

// 20:00 in India, 14:30 in London.
const NOW = new Date("2026-12-06T14:30:00Z")

const session = (overrides: Partial<SessionDetail> = {}) =>
    ({
        id: "s1",
        name: "Finishing",
        local_date: "2026-12-05",
        started_at: "2026-12-05T13:00:00Z", // 18:30 in India
        ended_at: "2026-12-05T13:45:00Z",
        duration_seconds: 2700,
        timezone: "Asia/Kolkata",
        source: "logged",
        notes: "",
        feel: null,
        routine_id: null,
        sport_id: null,
        exercises: [
            {
                id: "se1",
                exercise: { id: "ex-1", name: "Push-ups", measure: "reps", per_side: false, category_key: "strength", thumb_url: null, is_custom: false, available: true },
                name: "Push-ups",
                measure: "reps",
                per_side: false,
                order: 0,
                group: null,
                notes: "",
                sets: [{ id: "x", order: 0, side: "", target: null, pb_metrics: [], reps: 12, weight_kg: null, seconds: null, count: null, distance_m: null, made: null, attempts: null, rounds: null }],
            },
        ],
        ...overrides,
    }) as unknown as SessionDetail

const renderEditor = () =>
    render(
        <QueryClientProvider client={new QueryClient()}>
            <SessionEditor mode="edit" sessionId="s1" />
        </QueryClientProvider>
    )

const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
const sentBody = () => (mocks.mutate.mock.calls[0][0] as { body: Record<string, unknown> }).body

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(NOW)
    mocks.mutate.mockReset()
    mocks.toast.mockReset()
    mocks.markSeen.mockReset()
    mocks.navigate.mockReset()
    mocks.session = session()
    mocks.program = null
    mocks.sendNow.mockReset()
    mocks.fetchRoutine.mockReset()
    useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe("editing a session's time", () => {
    it("offers the start time, seeded on the session's own clock", () => {
        renderEditor()
        expect((screen.getByRole("combobox", { name: "Start time" }) as HTMLSelectElement).value).toBe("18:30")
        expect((screen.getByLabelText("Minutes") as HTMLInputElement).value).toBe("45")
    })

    it("saves a session made longer than it first ran, with no start", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "1" } })
        fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "0" } })
        save()

        expect(mocks.mutate).toHaveBeenCalledTimes(1)
        expect(mocks.mutate.mock.calls[0][0].id).toBe("s1")
        expect(sentBody()).toEqual({ name: "Finishing", notes: "", feel: null, local_date: "2026-12-05", duration_seconds: 3600 })
    })

    it("sends the moved start in the session's zone", () => {
        renderEditor()
        fireEvent.change(screen.getByRole("combobox", { name: "Start time" }), { target: { value: "17:30" } })
        save()

        expect(sentBody().started_at).toBe("2026-12-05T12:00:00.000Z")
        expect(sentBody().duration_seconds).toBe(2700)
    })

    it("reads the clock of the zone the session was logged in, not the training setting", () => {
        mocks.session = session({ timezone: "Europe/London" })
        renderEditor()

        const start = screen.getByRole("combobox", { name: "Start time" }) as HTMLSelectElement
        expect(start.value).toBe("13:00")
        fireEvent.change(start, { target: { value: "12:15" } })
        save()

        expect(sentBody().started_at).toBe("2026-12-05T12:15:00.000Z")
    })

    it("sends a new start when only the date moves", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-04" } })
        save()

        expect(sentBody().local_date).toBe("2026-12-04")
        expect(sentBody().started_at).toBe("2026-12-04T13:00:00.000Z")
    })

    it("refuses a start later than now, and sends nothing", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-06" } })
        fireEvent.change(screen.getByRole("combobox", { name: "Start time" }), { target: { value: "20:30" } })
        save()

        expect(mocks.mutate).not.toHaveBeenCalled()
        expect(screen.getByText("That's later than now.")).toBeTruthy()
    })

    it("leaves the exercises out when they weren't touched", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "2" } })
        save()
        expect("exercises" in sentBody()).toBe(false)
    })
})

describe("after the save", () => {
    const earned = (key: string, name: string, tier: string) => ({
        key,
        name,
        description: "",
        icon: "mdi:run",
        area: "training",
        tier,
        threshold: 50,
        unit: "sessions",
        unit_singular: "session",
    })

    const challenge = (name: string, completedNow: boolean) => ({
        id: name,
        slug: name.toLowerCase().replace(/ /g, "-"),
        name,
        icon: "mdi:run-fast",
        value: completedNow ? 12 : 7,
        target: 12,
        unit: "sessions",
        unit_singular: "session",
        ends_on: "2027-01-31",
        completed: completedNow,
        completed_now: completedNow,
    })

    // The mutation is mocked: answer it as the server would.
    const answer = (newBadges: ReturnType<typeof earned>[], challenges?: ReturnType<typeof challenge>[]) => {
        const options = mocks.mutate.mock.calls[0][1] as { onSuccess: (answer: unknown) => void }
        options.onSuccess({ session: session(), new_pbs: [], streak: null, new_badges: newBadges, challenges })
    }

    it("names the badge an edit earned in its one toast, and marks it seen", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "1" } })
        save()
        answer([earned("committed", "Committed", "silver"), earned("minutes", "Minutes trained", "bronze")])

        expect(mocks.toast).toHaveBeenCalledTimes(1)
        expect(mocks.toast).toHaveBeenCalledWith({
            title: "Badge earned: Committed · Silver +1 more",
            message: "Session updated",
            variant: "success",
        })
        expect(mocks.markSeen).toHaveBeenCalledWith(["committed", "minutes"])
        expect(mocks.navigate).toHaveBeenCalledWith("/training/history/s1", expect.anything())
    })

    it("says Session updated, and marks nothing, when nothing was earned", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "1" } })
        save()
        answer([])

        expect(mocks.toast).toHaveBeenCalledTimes(1)
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Session updated", variant: "success" })
        expect(mocks.markSeen).not.toHaveBeenCalled()
    })

    it("adds the challenge an edit completed to the badge toast", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "1" } })
        save()
        answer(
            [{ ...earned("challenge_january-kickoff", "January Kickoff", "gold"), area: "challenges" }],
            [challenge("January Kickoff", true), challenge("Hours Hunt", false)],
        )

        expect(mocks.toast).toHaveBeenCalledTimes(1)
        expect(mocks.toast).toHaveBeenCalledWith({
            title: "Badge earned: January Kickoff · Gold",
            message: "Challenge complete: January Kickoff · Session updated",
            variant: "success",
        })
        expect(mocks.markSeen).toHaveBeenCalledWith(["challenge_january-kickoff"])
    })

    it("a completed challenge without a badge in the answer gets its own toast", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "1" } })
        save()
        answer([], [challenge("January Kickoff", true)])

        expect(mocks.toast).toHaveBeenCalledTimes(1)
        expect(mocks.toast).toHaveBeenCalledWith({
            title: "Challenge complete: January Kickoff",
            message: "Session updated",
            variant: "success",
        })
        expect(mocks.markSeen).not.toHaveBeenCalled()
    })

    it("a challenge that only moved says nothing more", () => {
        renderEditor()
        fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "1" } })
        save()
        answer([], [challenge("January Kickoff", false)])

        expect(mocks.toast).toHaveBeenCalledWith({ title: "Session updated", variant: "success" })
    })
})

describe("logging a program day", () => {
    const followed = (overrides: Record<string, unknown> = {}): HomeProgram =>
        homeProgramSchema.parse({
            program_id: "p-1",
            name: "First touch",
            status: "active",
            done_days: 2,
            total_days: 12,
            progress: 0.17,
            current_day: { id: "d-3", week: 1, order: 3, title: "Ball work" },
            routine: { id: "r-1", name: "Ball mastery 1", estimated_minutes: 20, exercises_count: 1 },
            ...overrides,
        })

    const dayRoutine = {
        id: "r-1",
        name: "Ball mastery 1",
        description: "",
        sport_ids: [],
        items: [
            {
                id: "i-1",
                exercise: { id: "ex-7", name: "Toe taps", measure: "reps", per_side: false, category_key: "", thumb_url: null, locked: false, available: true },
                order: 0,
                group: null,
                sets: 1,
                reps: 20,
                seconds: null,
                count: null,
                distance_m: null,
                attempts: null,
                weight_kg: null,
                rest_seconds: 30,
                notes: "",
            },
        ],
    } as unknown as RoutineDetail

    const renderLog = () =>
        render(
            <QueryClientProvider client={new QueryClient()}>
                <SessionEditor mode="log" />
            </QueryClientProvider>
        )

    const countBox = () => screen.getByRole("checkbox", { name: /Count this as Week 1 · Day 3: Ball work/ }) as HTMLInputElement

    /** Fill from the day, type the reps, save: the payload that went into the outbox. */
    const logTheDay = async (count: boolean) => {
        renderLog()
        fireEvent.click(countBox())
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Fill from this day's routine" })))
        if (!count) fireEvent.click(countBox())
        fireEvent.change(screen.getByLabelText("Set 1, Reps"), { target: { value: "20" } })
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save session" })))
        const items = useOutboxStore.getState().items
        expect(items).toHaveLength(1)
        return items[0].payload as unknown as Record<string, unknown>
    }

    beforeEach(() => {
        useOutboxStore.setState({ items: [] })
        mocks.program = followed()
        mocks.fetchRoutine.mockResolvedValue(dayRoutine)
        mocks.sendNow.mockResolvedValue({ kind: "retry", message: "offline" })
    })

    it("offers the day, off by default, with the program's name", () => {
        renderLog()
        expect(countBox().checked).toBe(false)
        expect(screen.getByRole("region", { name: "Program" }).textContent).toContain("First touch")
        // Fill from the day only once it counts.
        expect(screen.queryByRole("button", { name: "Fill from this day's routine" })).toBeNull()
    })

    it("names the day by its routine when it has no title", () => {
        mocks.program = followed({ current_day: { id: "d-3", week: 1, order: 3, title: "" } })
        renderLog()
        expect(screen.getByRole("checkbox", { name: /Count this as Week 1 · Day 3: Ball mastery 1/ })).toBeTruthy()
    })

    it("Fill from this day's routine fills the session from it", async () => {
        renderLog()
        fireEvent.click(countBox())
        await act(async () => fireEvent.click(screen.getByRole("button", { name: "Fill from this day's routine" })))

        expect(mocks.fetchRoutine).toHaveBeenCalledWith("r-1")
        expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ball mastery 1")
        expect(screen.getByText("Toe taps")).toBeTruthy()
        // A session with exercises has nothing left to fill.
        expect(screen.queryByRole("button", { name: "Fill from this day's routine" })).toBeNull()
    })

    it("ticked: the log counts as the day (program_day_id)", async () => {
        const payload = await logTheDay(true)
        expect(payload.program_day_id).toBe("d-3")
        expect(payload.routine_id).toBe("r-1")
    })

    it("not ticked: no program_day_id, even from the day's routine", async () => {
        const payload = await logTheDay(false)
        expect("program_day_id" in payload).toBe(false)
    })

    it("no program, a finished one, or an edit: nothing about it", () => {
        mocks.program = null
        const { unmount } = renderLog()
        expect(screen.queryByRole("region", { name: "Program" })).toBeNull()
        unmount()

        mocks.program = followed({ status: "completed", current_day: null })
        const second = renderLog()
        expect(screen.queryByRole("region", { name: "Program" })).toBeNull()
        second.unmount()

        mocks.program = followed()
        renderEditor()
        expect(screen.queryByRole("region", { name: "Program" })).toBeNull()
    })
})
