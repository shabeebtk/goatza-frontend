// @vitest-environment jsdom
/**
 * The rest banner: "Rest 0:45" from the store's timestamps, −15 / +15 / Skip,
 * and at 0 the end cue plus "Rest over" for 3 s. A rest that ran out while
 * the app was hidden just ends, with no late cue.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useLiveSessionStore } from "../../store/liveSession.store"
import type { LiveSession } from "../../store/liveSessionLogic"
import RestBanner from "./RestBanner"

const cues = vi.hoisted(() => ({ cueEnd: vi.fn(), unlockSounds: vi.fn() }))
vi.mock("../../sounds", () => ({ cueEnd: cues.cueEnd, unlockSounds: cues.unlockSounds }))

const NOW = Date.parse("2026-12-06T10:00:00Z")
const CUES = { sound: true, vibration: true, voice_countdown: false }

const session = (rest: LiveSession["rest"]): LiveSession => ({
  userId: "u1",
  clientId: "c1",
  startedAt: NOW - 600_000,
  routineId: null,
  programDayId: null,
  name: "Morning",
  sportId: null,
  exercises: [],
  rest,
  timer: null,
  current: null,
})

function Banner() {
  const rest = useLiveSessionStore((s) => s.session?.rest ?? null)
  return <RestBanner rest={rest} cues={CUES} />
}

const clock = () => screen.queryByText((_, el) => el?.tagName === "P" && /^Rest \d+:\d\d$/.test(el.textContent ?? ""))
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })
const setVisibility = (state: "visible" | "hidden") =>
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true })

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "requestAnimationFrame", "cancelAnimationFrame"],
  })
  vi.setSystemTime(NOW)
  cues.cueEnd.mockReset()
  cues.unlockSounds.mockReset()
  setVisibility("visible")
  localStorage.clear()
  useAuthStore.setState({ user: { id: "u1", role: "player" }, actorType: "user", accessToken: "t" } as never)
  useLiveSessionStore.setState({ session: session({ endsAt: NOW + 45_000, total: 60 }) })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("RestBanner", () => {
  it("shows nothing without a rest", () => {
    useLiveSessionStore.setState({ session: session(null) })
    render(<Banner />)
    expect(clock()).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("counts the rest down", () => {
    render(<Banner />)
    expect(clock()?.textContent).toBe("Rest 0:45")
    // It redraws four times a second, so a little past 10 s.
    advance(10_300)
    expect(clock()?.textContent).toBe("Rest 0:35")
  })

  it("+15 and −15 move the end; Skip ends it", () => {
    render(<Banner />)
    fireEvent.click(screen.getByRole("button", { name: "15 seconds more rest" }))
    expect(clock()?.textContent).toBe("Rest 1:00")
    expect(cues.unlockSounds).toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "15 seconds less rest" }))
    fireEvent.click(screen.getByRole("button", { name: "15 seconds less rest" }))
    expect(clock()?.textContent).toBe("Rest 0:30")
    expect(useLiveSessionStore.getState().session?.rest?.endsAt).toBe(NOW + 30_000)

    fireEvent.click(screen.getByRole("button", { name: "Skip" }))
    expect(useLiveSessionStore.getState().session?.rest).toBeNull()
    expect(clock()).toBeNull()
    expect(cues.cueEnd).not.toHaveBeenCalled()
  })

  it("at 0: the end cue, the rest ends, and Rest over shows for 3 s", () => {
    render(<Banner />)
    advance(45_400)
    expect(cues.cueEnd).toHaveBeenCalledWith(CUES, "Rest over")
    expect(cues.cueEnd).toHaveBeenCalledTimes(1)
    expect(useLiveSessionStore.getState().session?.rest).toBeNull()
    expect(clock()).toBeNull()
    expect(screen.getAllByText("Rest over").length).toBeGreaterThan(0)
    const live = document.querySelector('[aria-live="polite"]')
    expect(live?.textContent).toBe("Rest over")

    advance(3_100)
    expect(screen.queryAllByText("Rest over")).toHaveLength(0)
    expect(live?.textContent).toBe("")
  })

  it("a rest that ended while hidden just goes, without a cue", () => {
    setVisibility("hidden")
    render(<Banner />)
    advance(46_000)
    expect(cues.cueEnd).not.toHaveBeenCalled()
    expect(useLiveSessionStore.getState().session?.rest).toBeNull()
    expect(screen.queryAllByText("Rest over")).toHaveLength(0)
  })

  it("a rest long over when the screen opens ends quietly", () => {
    useLiveSessionStore.setState({ session: session({ endsAt: NOW - 10_000, total: 60 }) })
    render(<Banner />)
    advance(600)
    expect(cues.cueEnd).not.toHaveBeenCalled()
    expect(useLiveSessionStore.getState().session?.rest).toBeNull()
  })
})
