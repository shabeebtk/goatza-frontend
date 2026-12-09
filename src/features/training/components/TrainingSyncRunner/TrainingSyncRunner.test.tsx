// @vitest-environment jsdom
/**
 * TrainingSyncRunner decides WHEN the outbox is sent: once auth has settled
 * with a user, when the phone comes back online, when the app comes back on
 * screen, and every minute while there is something pending. Sessions that
 * went up in the background say so ("Session synced" / "{n} sessions synced").
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useOutboxStore } from "../../store/outbox.store"
import TrainingSyncRunner from "./TrainingSyncRunner"

const mocks = vi.hoisted(() => ({ flush: vi.fn(), toast: vi.fn() }))

vi.mock("../../store/outboxSync", () => ({ flushOutbox: mocks.flush }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))

const signIn = (id: string | null, isLoading = false) =>
  useAuthStore.setState({ user: id ? { id, role: "player" } : null, isLoading, actorType: "user", accessToken: "t" } as never)

const renderRunner = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TrainingSyncRunner />
    </QueryClientProvider>
  )

const settle = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

const setVisibility = (state: "visible" | "hidden") =>
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true })

beforeEach(() => {
  mocks.flush.mockReset()
  mocks.flush.mockResolvedValue(0)
  mocks.toast.mockReset()
  useOutboxStore.setState({ items: [] })
  localStorage.clear()
  setVisibility("visible")
  signIn("u1")
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("TrainingSyncRunner", () => {
  it("flushes once on mount when signed in, quietly when nothing went up", async () => {
    const { container } = renderRunner()
    await settle()
    expect(container.innerHTML).toBe("")
    expect(mocks.flush).toHaveBeenCalledTimes(1)
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it("waits for auth to settle, and does nothing signed out", async () => {
    signIn("u1", true)
    renderRunner()
    await settle()
    expect(mocks.flush).not.toHaveBeenCalled()

    act(() => signIn("u1", false))
    await settle()
    expect(mocks.flush).toHaveBeenCalledTimes(1)
  })

  it("does nothing signed out", async () => {
    signIn(null)
    renderRunner()
    await settle()
    act(() => {
      window.dispatchEvent(new Event("online"))
    })
    expect(mocks.flush).not.toHaveBeenCalled()
  })

  it("says one session synced", async () => {
    mocks.flush.mockResolvedValue(1)
    renderRunner()
    await settle()
    expect(mocks.toast).toHaveBeenCalledWith({ title: "Session synced", variant: "success" })
  })

  it("says how many sessions synced", async () => {
    mocks.flush.mockResolvedValue(3)
    renderRunner()
    await settle()
    expect(mocks.toast).toHaveBeenCalledWith({ title: "3 sessions synced", variant: "success" })
  })

  it("flushes again when the phone comes back online", async () => {
    renderRunner()
    await settle()
    act(() => {
      window.dispatchEvent(new Event("online"))
    })
    await settle()
    expect(mocks.flush).toHaveBeenCalledTimes(2)
  })

  it("flushes when the app comes back on screen, not when it leaves", async () => {
    renderRunner()
    await settle()
    setVisibility("hidden")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    expect(mocks.flush).toHaveBeenCalledTimes(1)
    setVisibility("visible")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    await settle()
    expect(mocks.flush).toHaveBeenCalledTimes(2)
  })

  it("polls every minute only while this user has pending items", async () => {
    vi.useFakeTimers()
    useOutboxStore.getState().add("u2", {
      client_id: "theirs",
      name: "x",
      source: "live",
      started_at: "",
      ended_at: "",
      duration_seconds: 1,
      local_date: "2026-12-06",
      timezone: "UTC",
      exercises: [],
    })
    renderRunner()
    await settle()
    expect(mocks.flush).toHaveBeenCalledTimes(1)
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    expect(mocks.flush).toHaveBeenCalledTimes(1)

    act(() => {
      useOutboxStore.getState().add("u1", { ...useOutboxStore.getState().items[0].payload, client_id: "mine" })
    })
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    expect(mocks.flush).toHaveBeenCalledTimes(2)
  })

  it("stops listening once unmounted", async () => {
    const { unmount } = renderRunner()
    await settle()
    unmount()
    window.dispatchEvent(new Event("online"))
    expect(mocks.flush).toHaveBeenCalledTimes(1)
  })
})
