// @vitest-environment jsdom
/**
 * The set timer, drawn from the store's timestamps. A countdown has a 3-2-1
 * lead-in (a tick cue each, then Go), can pause / resume / cancel, and at 0
 * writes its duration into the set and hands back to the card. A stopwatch's
 * Stop writes the elapsed time to 2 dp. A countdown that ran out while the
 * app was hidden settles without a late beep.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { emptySetValues } from "../../types"
import { useLiveSessionStore } from "../../store/liveSession.store"
import type { LiveSession } from "../../store/liveSessionLogic"
import TimerPanel from "./TimerPanel"

const cues = vi.hoisted(() => ({
  cueTick: vi.fn(),
  cueGo: vi.fn(),
  cueEnd: vi.fn(),
  cancelCues: vi.fn(),
  unlockSounds: vi.fn(),
}))
vi.mock("../../sounds", () => cues)
vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))

const NOW = Date.parse("2026-12-06T10:00:00Z")
const CUES = { sound: true, vibration: true, voice_countdown: false }

const session = (measure = "time"): LiveSession => ({
  userId: "u1",
  clientId: "c1",
  startedAt: NOW,
  routineId: null,
  programDayId: null,
  name: "Morning",
  sportId: null,
  exercises: [
    {
      key: "ex",
      exerciseId: "id-ex",
      name: "Plank",
      measure,
      perSide: false,
      categoryKey: "core",
      thumbUrl: null,
      group: null,
      restSeconds: 60,
      notes: "",
      sets: [{ key: "s1", side: "", values: emptySetValues(), target: { seconds: 30 }, done: false }],
    },
  ],
  rest: null,
  timer: null,
  current: { exerciseKey: "ex", setKey: "s1" },
})

const onFinished = vi.fn()

function Panel() {
  const timer = useLiveSessionStore((s) => s.session?.timer ?? null)
  return timer ? <TimerPanel key={`${timer.setKey}-${timer.startedAt}`} timer={timer} cues={CUES} onFinished={onFinished} /> : null
}

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })
const store = () => useLiveSessionStore.getState()
const panel = () => screen.queryByRole("timer")
const setVisibility = (state: "visible" | "hidden") =>
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true })

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "requestAnimationFrame", "cancelAnimationFrame"],
  })
  vi.setSystemTime(NOW)
  Object.values(cues).forEach((fn) => fn.mockReset())
  onFinished.mockReset()
  setVisibility("visible")
  localStorage.clear()
  useAuthStore.setState({ user: { id: "u1", role: "player" }, actorType: "user", accessToken: "t" } as never)
  useLiveSessionStore.setState({ session: session() })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("TimerPanel: countdown", () => {
  it("counts in 3-2-1 with a tick each, then Go", () => {
    store().startTimer("s1", "countdown", 30)
    render(<Panel />)
    advance(40)
    expect(panel()?.getAttribute("aria-label")).toBe("Get ready: 3")
    expect(cues.cueTick).toHaveBeenLastCalledWith(3, CUES)
    advance(1_000)
    expect(cues.cueTick).toHaveBeenLastCalledWith(2, CUES)
    advance(1_000)
    expect(cues.cueTick).toHaveBeenLastCalledWith(1, CUES)
    expect(cues.cueTick).toHaveBeenCalledTimes(3)
    advance(1_000)
    expect(cues.cueGo).toHaveBeenCalledTimes(1)
    expect(panel()?.getAttribute("aria-label")).toBe("Go: 0:30")
    advance(10_000)
    expect(panel()?.getAttribute("aria-label")).toBe("Go: 0:20")
  })

  it("at 0 it fills the set's seconds, cues the end and hands back", () => {
    store().startTimer("s1", "countdown", 30)
    render(<Panel />)
    advance(33_100)
    expect(cues.cueEnd).toHaveBeenCalledWith(CUES)
    expect(onFinished).toHaveBeenCalledTimes(1)
    expect(store().session?.timer).toBeNull()
    expect(store().session?.exercises[0].sets[0].values.seconds).toBe(30)
    expect(panel()).toBeNull()
  })

  it("pause holds the clock; resume carries on from there", () => {
    store().startTimer("s1", "countdown", 30, false)
    render(<Panel />)
    advance(5_000)
    fireEvent.click(screen.getByRole("button", { name: "Pause" }))
    expect(store().session?.timer?.pausedAt).not.toBeNull()
    expect(panel()?.getAttribute("aria-label")).toBe("Paused: 0:25")
    advance(60_000)
    expect(panel()?.getAttribute("aria-label")).toBe("Paused: 0:25")
    expect(onFinished).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Resume" }))
    expect(store().session?.timer?.pausedTotalMs).toBe(60_000)
    advance(5_040)
    expect(panel()?.getAttribute("aria-label")).toBe("Go: 0:20")
    advance(20_100)
    expect(onFinished).toHaveBeenCalledTimes(1)
  })

  it("cancel stops speech and the timer, writing nothing", () => {
    store().startTimer("s1", "countdown", 30)
    render(<Panel />)
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(cues.cancelCues).toHaveBeenCalled()
    expect(store().session?.timer).toBeNull()
    expect(store().session?.exercises[0].sets[0].values.seconds).toBeNull()
    expect(onFinished).not.toHaveBeenCalled()
  })

  it("ran out while hidden: settled with no late beep", () => {
    store().startTimer("s1", "countdown", 30)
    setVisibility("hidden")
    render(<Panel />)
    advance(40_000)
    expect(cues.cueTick).not.toHaveBeenCalled()
    expect(cues.cueGo).not.toHaveBeenCalled()
    expect(cues.cueEnd).not.toHaveBeenCalled()
    expect(onFinished).toHaveBeenCalledTimes(1)
    expect(store().session?.exercises[0].sets[0].values.seconds).toBe(30)
  })

  it("long over when the screen comes back: settled without the end cue", () => {
    useLiveSessionStore.setState({
      session: {
        ...session(),
        timer: { setKey: "s1", kind: "countdown", startedAt: NOW - 120_000, durationMs: 30_000, pausedAt: null, pausedTotalMs: 0 },
      },
    })
    render(<Panel />)
    advance(50)
    expect(cues.cueEnd).not.toHaveBeenCalled()
    expect(onFinished).toHaveBeenCalledTimes(1)
  })
})

describe("TimerPanel: stopwatch", () => {
  it("runs with hundredths; Stop writes the time to 2 dp and hands back", () => {
    useLiveSessionStore.setState({ session: session("time_to_complete") })
    store().startTimer("s1", "stopwatch", null)
    render(<Panel />)
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull()
    advance(12_340)
    expect(panel()?.getAttribute("aria-label")).toMatch(/^Running: 12\.3\d$/)
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(onFinished).toHaveBeenCalledTimes(1)
    expect(store().session?.timer).toBeNull()
    // Stop writes the time as of the last redraw (at most a frame behind), to 2 dp.
    const seconds = store().session!.exercises[0].sets[0].values.seconds!
    expect(seconds).toBeGreaterThanOrEqual(12.3)
    expect(seconds).toBeLessThanOrEqual(12.34)
    expect(Math.round(seconds * 100) / 100).toBe(seconds)
    expect(cues.cueEnd).not.toHaveBeenCalled()
  })
})
