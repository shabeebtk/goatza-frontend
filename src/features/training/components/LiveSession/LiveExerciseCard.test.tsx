// @vitest-environment jsdom
/**
 * One exercise card in the live session, against the real store. Pins the ✓:
 * it ticks with what was typed, fills from the target or last time, and when
 * a required field is still empty it focuses that box and says so instead.
 * Also Previous (a tap copies last time in), add / delete set, the per-side
 * set labels, and the timed measures: the next-up row's Start button, a
 * countdown reaching 0 filling and ticking the set, and count_in_time asking
 * "How many?" afterwards.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useLiveSessionStore } from "../../store/liveSession.store"
import type { LiveExercise, LiveSession, LiveSet } from "../../store/liveSessionLogic"
import { DEFAULT_UNITS, emptySetValues, type LoggedSet } from "../../types"
import LiveExerciseCard from "./LiveExerciseCard"

const mocks = vi.hoisted(() => ({ toast: vi.fn() }))

vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("../../sounds", () => ({
  unlockSounds: vi.fn(),
  cueTick: vi.fn(),
  cueGo: vi.fn(),
  cueEnd: vi.fn(),
  cancelCues: vi.fn(),
}))

const NOW = Date.parse("2026-12-06T10:00:00Z")
const CUES = { sound: false, vibration: false, voice_countdown: false }

const row = (key: string, overrides: Partial<LiveSet> = {}): LiveSet => ({
  key,
  side: "",
  values: emptySetValues(),
  target: null,
  done: false,
  ...overrides,
})

const exercise = (sets: LiveSet[], overrides: Partial<LiveExercise> = {}): LiveExercise => ({
  key: "ex",
  exerciseId: "id-ex",
  name: "Push-ups",
  measure: "reps",
  perSide: false,
  categoryKey: "strength",
  thumbUrl: null,
  group: null,
  restSeconds: 60,
  notes: "",
  sets,
  ...overrides,
})

const start = (ex: LiveExercise) => {
  const session: LiveSession = {
    userId: "u1",
    clientId: "c1",
    startedAt: NOW,
    routineId: null,
    programDayId: null,
    name: "Morning",
    sportId: null,
    exercises: [ex],
    rest: null,
    timer: null,
    current: { exerciseKey: ex.key, setKey: ex.sets[0].key },
  }
  useLiveSessionStore.setState({ session })
}

function Card({ last = null }: { last?: LoggedSet[] | null }) {
  const session = useLiveSessionStore((s) => s.session)
  if (!session) return null
  return (
    <LiveExerciseCard
      exercise={session.exercises[0]}
      current={session.current}
      timer={session.timer}
      last={last}
      catalog={undefined}
      units={DEFAULT_UNITS}
      cues={CUES}
      onOpenHowTo={() => undefined}
      onOpenOptions={() => undefined}
    />
  )
}

const sets = () => useLiveSessionStore.getState().session!.exercises[0].sets
const button = (name: string | RegExp) => screen.getByRole("button", { name })
const input = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })
const frame = () =>
  act(() => {
    vi.advanceTimersToNextFrame()
  })

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "requestAnimationFrame", "cancelAnimationFrame"],
  })
  vi.setSystemTime(NOW)
  mocks.toast.mockReset()
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true })
  localStorage.clear()
  useAuthStore.setState({ user: { id: "u1", role: "player" }, actorType: "user", accessToken: "t" } as never)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("LiveExerciseCard: ticking", () => {
  it("ticks a set with what was typed, and starts the rest", () => {
    start(exercise([row("s1"), row("s2")]))
    render(<Card />)
    fireEvent.change(input("Set 1 Reps"), { target: { value: "12" } })
    expect(sets()[0].values.reps).toBe(12)

    fireEvent.click(button("Tick set 1"))
    expect(sets()[0].done).toBe(true)
    expect(button("Set 1 done. Untick").getAttribute("aria-pressed")).toBe("true")
    expect(useLiveSessionStore.getState().session?.rest?.total).toBe(60)
    expect(useLiveSessionStore.getState().session?.current?.setKey).toBe("s2")
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it("a missing required field takes focus and is named in a toast", () => {
    start(exercise([row("s1")]))
    render(<Card />)
    fireEvent.click(button("Tick set 1"))
    expect(sets()[0].done).toBe(false)
    expect(document.activeElement).toBe(input("Set 1 Reps"))
    expect(mocks.toast).toHaveBeenCalledWith({ title: "Enter reps first", variant: "info" })
  })

  it("names the first missing field of a two-field measure", () => {
    start(exercise([row("s1", { values: { ...emptySetValues(), reps: 8 } })], { measure: "weight_reps" }))
    render(<Card />)
    fireEvent.click(button("Tick set 1"))
    expect(document.activeElement).toBe(input("Set 1 Weight"))
    expect(mocks.toast).toHaveBeenCalledWith({ title: "Enter weight first", variant: "info" })
  })

  it("fills an empty field from the target, shown as the placeholder", () => {
    start(exercise([row("s1", { target: { reps: 15 } })]))
    render(<Card />)
    expect(input("Set 1 Reps").placeholder).toBe("15")
    fireEvent.click(button("Tick set 1"))
    expect(sets()[0]).toMatchObject({ done: true, values: { reps: 15 } })
  })

  it("untick puts the set back", () => {
    start(exercise([row("s1", { values: { ...emptySetValues(), reps: 5 } }), row("s2")]))
    render(<Card />)
    fireEvent.click(button("Tick set 1"))
    fireEvent.click(button("Set 1 done. Untick"))
    expect(sets()[0].done).toBe(false)
    expect(useLiveSessionStore.getState().session?.current?.setKey).toBe("s1")
  })
})

describe("LiveExerciseCard: previous", () => {
  const last = [{ ...emptySetValues(), order: 0, side: "", reps: 8 }]

  it("a tap copies last time in", () => {
    start(exercise([row("s1")]))
    render(<Card last={last} />)
    expect(input("Set 1 Reps").placeholder).toBe("8")
    fireEvent.click(button(/^Copy last time:/))
    expect(sets()[0].values.reps).toBe(8)
    expect(input("Set 1 Reps").value).toBe("8")
  })

  it("an empty field fills from last time on tick", () => {
    start(exercise([row("s1")]))
    render(<Card last={last} />)
    fireEvent.click(button("Tick set 1"))
    expect(sets()[0]).toMatchObject({ done: true, values: { reps: 8 } })
  })

  it("no last time reads —", () => {
    start(exercise([row("s1")]))
    render(<Card />)
    expect(screen.getByText("—")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^Copy last time:/ })).toBeNull()
  })
})

describe("LiveExerciseCard: sets", () => {
  it("labels a per-side exercise's sets 1L 1R 2L 2R", () => {
    start(exercise([row("a", { side: "left" }), row("b", { side: "right" }), row("c", { side: "left" }), row("d", { side: "right" })], { perSide: true }))
    render(<Card />)
    for (const label of ["1L", "1R", "2L", "2R"]) expect(button(`Set ${label} options`)).toBeTruthy()
  })

  it("Add set adds a row", () => {
    start(exercise([row("s1")]))
    render(<Card />)
    fireEvent.click(button("Add set"))
    expect(sets()).toHaveLength(2)
    expect(button("Tick set 2")).toBeTruthy()
  })

  it("Add set at the limit says so", () => {
    start(exercise(Array.from({ length: 30 }, (_, i) => row(`s${i}`))))
    render(<Card />)
    fireEvent.click(button("Add set"))
    expect(sets()).toHaveLength(30)
    expect(mocks.toast).toHaveBeenCalledWith({ title: "You can add up to 30 sets to an exercise.", variant: "error" })
  })

  it("a set's menu deletes it", () => {
    start(exercise([row("s1"), row("s2")]))
    render(<Card />)
    fireEvent.click(button("Set 2 options"))
    fireEvent.click(button("Delete set 2"))
    expect(sets().map((s) => s.key)).toEqual(["s1"])
  })
})

describe("LiveExerciseCard: timers", () => {
  it("the next-up row of a timed set offers its countdown, with a lead-in", () => {
    start(exercise([row("s1", { target: { seconds: 30 } }), row("s2", { target: { seconds: 30 } })], { measure: "time" }))
    render(<Card />)
    expect(screen.getAllByRole("button", { name: /^Start/ })).toHaveLength(1)
    fireEvent.click(button("Start 0:30"))
    expect(useLiveSessionStore.getState().session?.timer).toMatchObject({
      setKey: "s1",
      kind: "countdown",
      durationMs: 30_000,
      startedAt: NOW + 3000,
    })
    expect(screen.getByRole("timer")).toBeTruthy()
    expect(document.querySelector("table")?.hasAttribute("data-hidden")).toBe(true)
  })

  it("a countdown reaching 0 fills the seconds and ticks the set", () => {
    start(exercise([row("s1", { target: { seconds: 30 } }), row("s2")], { measure: "time" }))
    render(<Card />)
    fireEvent.click(button("Start 0:30"))
    advance(33_200)
    advance(100)
    expect(useLiveSessionStore.getState().session?.timer).toBeNull()
    expect(sets()[0]).toMatchObject({ done: true, values: { seconds: 30 } })
    expect(screen.queryByRole("timer")).toBeNull()
  })

  it("count_in_time asks How many? once the countdown ends", () => {
    start(exercise([row("s1", { target: { seconds: 30 } })], { measure: "count_in_time" }))
    render(<Card />)
    fireEvent.click(button("Start 30s"))
    // Frame by frame near the end, so React commits the question before the
    // next frame focuses it (as a browser would).
    advance(32_900)
    for (let i = 0; i < 30 && useLiveSessionStore.getState().session?.timer; i += 1) frame()
    frame()
    expect(sets()[0].done).toBe(false)
    expect(sets()[0].values.seconds).toBe(30)
    const ask = screen.getByLabelText("How many?") as HTMLInputElement
    expect(document.activeElement).toBe(ask)
    fireEvent.change(ask, { target: { value: "25 touches" } })
    expect(sets()[0].values.count).toBe(25)
    fireEvent.click(button("Done"))
    expect(sets()[0]).toMatchObject({ done: true, values: { seconds: 30, count: 25 } })
  })

  it("a stopwatch measure, and time with no target, count up", () => {
    start(exercise([row("s1")], { measure: "time_to_complete" }))
    const { unmount } = render(<Card />)
    fireEvent.click(button("Start stopwatch"))
    expect(useLiveSessionStore.getState().session?.timer).toMatchObject({ kind: "stopwatch", startedAt: NOW, durationMs: null })
    unmount()

    start(exercise([row("s1")], { measure: "time" }))
    render(<Card />)
    fireEvent.click(button("Start timer"))
    expect(useLiveSessionStore.getState().session?.timer).toMatchObject({ kind: "stopwatch", durationMs: null })
  })

  it("an untimed measure has no Start", () => {
    start(exercise([row("s1")]))
    render(<Card />)
    expect(screen.queryByRole("button", { name: /^Start/ })).toBeNull()
  })
})
