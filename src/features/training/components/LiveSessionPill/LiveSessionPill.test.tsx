// @vitest-environment jsdom
/**
 * The "Session · 12:34 · Resume" pill shown across the app. It must stay
 * hidden for anyone but the session's owner, while acting as an organization,
 * on /training/live itself and on every focused (full-screen) route, and
 * otherwise show the running clock, the rest left, and a way back.
 */

import { act, cleanup, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useLiveSessionStore } from "../../store/liveSession.store"
import type { LiveSession } from "../../store/liveSessionLogic"
import LiveSessionPill from "./LiveSessionPill"

const nav = vi.hoisted(() => ({ pathname: "/home" }))

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))

const NOW = Date.parse("2026-12-06T10:00:00Z")

const session = (overrides: Partial<LiveSession> = {}): LiveSession => ({
  userId: "u1",
  clientId: "c1",
  startedAt: NOW - 754_000,
  routineId: null,
  programDayId: null,
  name: "Morning",
  sportId: null,
  exercises: [],
  rest: null,
  timer: null,
  current: null,
  ...overrides,
})

const signIn = (id: string, actorType: "user" | "organization" = "user") =>
  useAuthStore.setState({ user: { id, role: "player" }, actorType, accessToken: "t" } as never)

const pill = () => screen.queryByRole("link")

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  nav.pathname = "/home"
  localStorage.clear()
  useLiveSessionStore.setState({ session: session() })
  signIn("u1")
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("LiveSessionPill", () => {
  it("shows the elapsed time and a way back to the session", () => {
    render(<LiveSessionPill />)
    const link = pill()!
    expect(link.getAttribute("href")).toBe("/training/live")
    expect(link.getAttribute("aria-label")).toBe("Training session in progress, 12:34. Resume")
    expect(screen.getByText("Session · 12:34")).toBeTruthy()
    expect(screen.getByText("Resume")).toBeTruthy()
    expect(screen.queryByText(/^Rest/)).toBeNull()
  })

  it("keeps the clock running", () => {
    render(<LiveSessionPill />)
    act(() => {
      vi.advanceTimersByTime(2_000)
    })
    expect(screen.getByText("Session · 12:36")).toBeTruthy()
  })

  it("shows the rest left while resting", () => {
    useLiveSessionStore.setState({ session: session({ rest: { endsAt: NOW + 45_000, total: 60 } }) })
    render(<LiveSessionPill />)
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "Rest 0:45")).toBeTruthy()
  })

  it("no rest line once the rest is over", () => {
    useLiveSessionStore.setState({ session: session({ rest: { endsAt: NOW - 1, total: 60 } }) })
    render(<LiveSessionPill />)
    expect(screen.queryByText(/Rest/)).toBeNull()
  })

  it("is hidden with no session", () => {
    useLiveSessionStore.setState({ session: null })
    const { container } = render(<LiveSessionPill />)
    expect(container.innerHTML).toBe("")
  })

  it("is hidden from another user on the same phone", () => {
    signIn("u2")
    const { container } = render(<LiveSessionPill />)
    expect(container.innerHTML).toBe("")
  })

  it("is hidden while acting as an organization", () => {
    signIn("u1", "organization")
    const { container } = render(<LiveSessionPill />)
    expect(container.innerHTML).toBe("")
  })

  it.each(["/training/live", "/training/live/anything", "/training/setup", "/training/routines/new", "/messages/sam", "/organization/create"])(
    "is hidden on %s",
    (path) => {
      nav.pathname = path
      const { container } = render(<LiveSessionPill />)
      expect(container.innerHTML).toBe("")
    }
  )

  it("shows on an ordinary training page", () => {
    nav.pathname = "/training"
    render(<LiveSessionPill />)
    expect(pill()).toBeTruthy()
  })
})
