// @vitest-environment jsdom
/**
 * useStartSession: every way into a live session. Starting while this user
 * already has one must ask first ("You have a session in progress.") and
 * never quietly throw the old one away; "Resume it" goes back to it,
 * "Discard and start new" replaces it. Left-out routine items are announced.
 * A program day fetches its routine and starts as that day; a day whose
 * routine is gone (unavailable, a 404, every exercise removed) is refused.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { AxiosError } from "axios"
import type { ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useLiveSessionStore } from "../store/liveSession.store"
import type { ExerciseItem, RoutineDetail, RoutineEntry } from "../types"
import { PROGRAM_DAY_UNAVAILABLE_MESSAGE, useStartSession, type ProgramDayToStart } from "./useStartSession"

const mocks = vi.hoisted(() => ({ push: vi.fn(), toast: vi.fn(), fetchRoutine: vi.fn() }))

vi.mock("../services/training.api", () => ({ fetchRoutineApi: (id: string) => mocks.fetchRoutine(id) }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn(), back: vi.fn() }) }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("./useTrainingUnits", () => ({
  useTrainingUnits: () => ({ settings: { rest_default_seconds: 75 }, units: {}, today: "2026-12-06", timeZone: "UTC" }),
}))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
  default: (props: {
    open: boolean
    title: string
    message: string
    confirmLabel: string
    cancelLabel: string
    onConfirm: () => void
    onCancel: () => void
  }) =>
    props.open ? (
      <div role="alertdialog" aria-label={props.title}>
        <p>{props.message}</p>
        <button onClick={props.onConfirm}>{props.confirmLabel}</button>
        <button onClick={props.onCancel}>{props.cancelLabel}</button>
      </div>
    ) : null,
}))

const exerciseItem = (id: string): ExerciseItem =>
  ({
    id,
    slug: null,
    name: `Exercise ${id}`,
    sport_ids: [],
    category: { key: "strength", name: "", icon: "" },
    level: "",
    measure: "reps",
    per_side: false,
    spaces: [],
    equipment: [],
    needs_partner: false,
    access: "free",
    locked: false,
    is_custom: false,
    thumb_url: null,
    media_kinds: [],
    defaults: { sets: 2, reps: 10, seconds: null, count: null, distance_m: null, attempts: null, weight_kg: null, rest_seconds: 30 },
    pb: null,
  }) as ExerciseItem

const entry = (id: string, available = true): RoutineEntry => ({
  id,
  exercise: { id: `ex-${id}`, name: id, measure: "reps", per_side: false, category_key: "", thumb_url: null, locked: false, available },
  order: 0,
  group: null,
  sets: 1,
  reps: 5,
  seconds: null,
  count: null,
  distance_m: null,
  attempts: null,
  weight_kg: null,
  rest_seconds: 30,
  notes: "",
})

const routine = (items: RoutineEntry[]): RoutineDetail =>
  ({
    id: "r-1",
    name: "Morning",
    description: "",
    sport_ids: [],
    items,
  }) as unknown as RoutineDetail

const DAY: ProgramDayToStart = { id: "day-2", week: 1, order: 2, routineId: "r-1", available: true }

function Harness({ detail, items, day }: { detail?: RoutineDetail; items?: ExerciseItem[]; day?: ProgramDayToStart }) {
  const start = useStartSession()
  return (
    <div>
      <button onClick={start.startEmpty}>empty</button>
      <button onClick={() => start.startFromRoutine(detail ?? routine([entry("a")]))}>routine</button>
      <button onClick={() => start.startWithExercises(items ?? [exerciseItem("x")])}>exercises</button>
      <button onClick={() => void start.startProgramDay({ name: "First touch" }, day ?? DAY)}>program day</button>
      {start.startingDayId && <p>starting {start.startingDayId}</p>}
      {start.dialog}
    </div>
  )
}

/** The hook fetches a program day's routine through the query client. */
const show = (ui: ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const notFound = () => new AxiosError("Not found", "ERR_BAD_REQUEST", undefined, undefined, { status: 404, data: {} } as never)

const signIn = (id: string | null) =>
  useAuthStore.setState({ user: id ? { id, role: "player" } : null, actorType: "user", accessToken: "t" } as never)
const session = () => useLiveSessionStore.getState().session
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))

beforeEach(() => {
  mocks.push.mockReset()
  mocks.toast.mockReset()
  mocks.fetchRoutine.mockReset()
  localStorage.clear()
  useLiveSessionStore.setState({ session: null })
  signIn("u1")
})

afterEach(cleanup)

describe("useStartSession", () => {
  it("starts at once with no session in progress", () => {
    show(<Harness />)
    click("empty")
    expect(session()?.userId).toBe("u1")
    expect(mocks.push).toHaveBeenCalledWith("/training/live")
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  it("starts with exercises at the player's rest", () => {
    show(<Harness />)
    click("exercises")
    expect(session()?.exercises[0].restSeconds).toBe(75)
    expect(session()?.name).toBe("Exercise x")
  })

  it("says how many routine exercises were left out", () => {
    const { unmount } = show(<Harness detail={routine([entry("a"), entry("b", false)])} />)
    click("routine")
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "1 exercise isn't available any more and was left out",
      variant: "warning",
    })
    unmount()

    useLiveSessionStore.setState({ session: null })
    show(<Harness detail={routine([entry("a"), entry("b", false), entry("c", false)])} />)
    click("routine")
    expect(mocks.toast).toHaveBeenLastCalledWith({
      title: "2 exercises aren't available any more and were left out",
      variant: "warning",
    })
    expect(session()?.routineId).toBe("r-1")
  })

  it("asks first when this user has a session in progress", () => {
    show(<Harness />)
    click("empty")
    const first = session()!.clientId
    mocks.push.mockReset()

    click("routine")
    expect(screen.getByRole("alertdialog", { name: "You have a session in progress." })).toBeTruthy()
    expect(mocks.push).not.toHaveBeenCalled()
    expect(session()!.clientId).toBe(first)
  })

  it("Resume it goes back to the session as it was", () => {
    show(<Harness />)
    click("empty")
    const first = session()!.clientId
    mocks.push.mockReset()
    click("exercises")
    click("Resume it")
    expect(mocks.push).toHaveBeenCalledWith("/training/live")
    expect(session()!.clientId).toBe(first)
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  it("Discard and start new replaces it with the one asked for", () => {
    show(<Harness />)
    click("empty")
    const first = session()!.clientId
    mocks.push.mockReset()
    click("exercises")
    click("Discard and start new")
    expect(session()!.clientId).not.toBe(first)
    expect(session()!.exercises).toHaveLength(1)
    expect(mocks.push).toHaveBeenCalledWith("/training/live")
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  it("another user's session doesn't ask: theirs is replaced", () => {
    useLiveSessionStore.setState({
      session: { ...useLiveSessionStore.getState().session, userId: "u2", clientId: "theirs" } as never,
    })
    show(<Harness />)
    click("empty")
    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(session()?.userId).toBe("u1")
  })

  it("goes nowhere signed out", () => {
    signIn(null)
    show(<Harness />)
    click("empty")
    click("exercises")
    click("routine")
    expect(mocks.push).not.toHaveBeenCalled()
    expect(session()).toBeNull()
  })
})

describe("startProgramDay", () => {
  it("fetches the day's routine and starts it as that day", async () => {
    mocks.fetchRoutine.mockResolvedValue(routine([entry("a")]))
    show(<Harness />)
    click("program day")
    await waitFor(() => expect(session()?.programDayId).toBe("day-2"))
    expect(mocks.fetchRoutine).toHaveBeenCalledWith("r-1")
    expect(session()?.routineId).toBe("r-1")
    expect(session()?.name).toBe("First touch · Week 1 · Day 2")
    expect(mocks.push).toHaveBeenCalledWith("/training/live")
    await waitFor(() => expect(screen.queryByText("starting day-2")).toBeNull())
  })

  it("a day whose routine is unavailable is refused without asking the server", () => {
    show(<Harness day={{ ...DAY, available: false }} />)
    click("program day")
    expect(mocks.toast).toHaveBeenCalledWith({ title: PROGRAM_DAY_UNAVAILABLE_MESSAGE, variant: "warning" })
    expect(mocks.fetchRoutine).not.toHaveBeenCalled()
    expect(session()).toBeNull()
  })

  it("a routine that is gone (404) is refused", async () => {
    mocks.fetchRoutine.mockRejectedValue(notFound())
    show(<Harness />)
    click("program day")
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({ title: PROGRAM_DAY_UNAVAILABLE_MESSAGE, variant: "warning" })
    )
    expect(session()).toBeNull()
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it("a routine whose every exercise is gone is refused", async () => {
    mocks.fetchRoutine.mockResolvedValue(routine([entry("a", false)]))
    show(<Harness />)
    click("program day")
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({ title: PROGRAM_DAY_UNAVAILABLE_MESSAGE, variant: "warning" })
    )
    expect(session()).toBeNull()
  })

  it("any other failure says to try again", async () => {
    mocks.fetchRoutine.mockRejectedValue(new Error("offline"))
    show(<Harness />)
    click("program day")
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(mocks.toast.mock.calls[0][0]).toMatchObject({ variant: "error" })
    expect(session()).toBeNull()
  })

  it("with a session in progress it asks first, like every start", async () => {
    mocks.fetchRoutine.mockResolvedValue(routine([entry("a")]))
    show(<Harness />)
    click("empty")
    mocks.push.mockReset()
    click("program day")
    expect(await screen.findByRole("alertdialog", { name: "You have a session in progress." })).toBeTruthy()
    click("Discard and start new")
    expect(session()?.programDayId).toBe("day-2")
    expect(mocks.push).toHaveBeenCalledWith("/training/live")
  })
})
