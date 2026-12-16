/**
 * The session bootstrap against a server that is not simply up.
 *
 * A 429 lasts up to a minute and says nothing about the session, so it is
 * waited out with `isLoading` still true: AuthGuard redirects the moment that
 * goes false, which is how a crowd on one Wi-Fi got signed-in people sent to
 * the login page. Network errors and 5xx keep their two short retries.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import { initAuth } from "./initAuth"
import { SessionExpiredError } from "./refreshManager"

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), user: vi.fn() }))

vi.mock("./refreshManager", async () => ({
  ...(await vi.importActual<object>("./refreshManager")),
  getFreshAccessToken: () => mocks.refresh(),
}))
vi.mock("@/features/auth/services/auth.api", () => ({ getUserApi: () => mocks.user() }))

const http = (status: number, retryAfter?: number, inBody = false) => ({
  response: {
    status,
    headers: retryAfter !== undefined && !inBody ? { "retry-after": String(retryAfter) } : {},
    data: { success: false, data: inBody ? { code: "rate_limited", retry_after: retryAfter } : {} },
  },
})

const auth = () => useAuthStore.getState()

/** Every state the store went through, so a brief false is caught too. */
let seen: { isLoading: boolean; isAuthenticated: boolean; exit: string | null }[]
let stopWatching: () => void

beforeEach(() => {
  vi.useFakeTimers()
  mocks.refresh.mockReset().mockResolvedValue("token")
  mocks.user.mockReset().mockResolvedValue({ id: "u1", username: "arjun" })
  useAuthStore.setState({
    accessToken: null,
    user: null,
    isAuthenticated: false,
    isLoading: true,
    isReconnecting: false,
    authExitReason: null,
  })
  seen = []
  stopWatching = useAuthStore.subscribe((state) =>
    seen.push({
      isLoading: state.isLoading,
      isAuthenticated: state.isAuthenticated,
      exit: state.authExitReason,
    })
  )
})

afterEach(() => {
  stopWatching()
  vi.useRealTimers()
})

describe("rate limited", () => {
  it("waits as long as it is told, asks again, and never lets the guard redirect", async () => {
    mocks.refresh.mockRejectedValueOnce(http(429, 42))
    const done = initAuth()

    await vi.advanceTimersByTimeAsync(41_000)
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    expect(auth().isLoading).toBe(true)
    expect(auth().isReconnecting).toBe(true)

    await vi.advanceTimersByTimeAsync(1_000)
    await done

    expect(mocks.refresh).toHaveBeenCalledTimes(2)
    expect(auth()).toMatchObject({ isAuthenticated: true, isLoading: false, isReconnecting: false })
    // AuthGuard redirects on exactly this, so it may not happen even once.
    expect(seen.filter((s) => !s.isLoading && !s.isAuthenticated)).toEqual([])
    expect(seen.filter((s) => s.exit !== null)).toEqual([])
  })

  it("outlasts more 429s than there are ordinary retries", async () => {
    for (let i = 0; i < 4; i++) mocks.refresh.mockRejectedValueOnce(http(429, 60))
    const done = initAuth()

    await vi.advanceTimersByTimeAsync(4 * 60_000)
    await done

    expect(mocks.refresh).toHaveBeenCalledTimes(5)
    expect(auth().isAuthenticated).toBe(true)
    expect(seen.filter((s) => !s.isLoading && !s.isAuthenticated)).toEqual([])
  })

  it("is the same when /user/details is what was refused, and reads the body's wait", async () => {
    mocks.user.mockRejectedValueOnce(http(429, 5, true))
    const done = initAuth()

    await vi.advanceTimersByTimeAsync(4_900)
    expect(mocks.user).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(100)
    await done

    expect(auth().isAuthenticated).toBe(true)
  })

  it("waits 20 seconds when the server did not say", async () => {
    mocks.refresh.mockRejectedValueOnce(http(429))
    const done = initAuth()

    await vi.advanceTimersByTimeAsync(19_900)
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(100)
    await done
    expect(mocks.refresh).toHaveBeenCalledTimes(2)
  })

  it("says nothing about a wait too short to notice", async () => {
    mocks.refresh.mockRejectedValueOnce(http(429, 1))
    const done = initAuth()

    await vi.advanceTimersByTimeAsync(500)
    expect(auth()).toMatchObject({ isLoading: true, isReconnecting: false })
    await vi.advanceTimersByTimeAsync(500)
    await done
  })

  it("stops asking once they have signed in themselves meanwhile", async () => {
    mocks.refresh.mockRejectedValueOnce(http(429, 30))
    const done = initAuth()
    await vi.advanceTimersByTimeAsync(10_000)
    auth().setSession({ token: "from-the-form", user: { id: "u2", username: "meera" } })

    await vi.advanceTimersByTimeAsync(20_000)
    await done

    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    expect(auth().accessToken).toBe("from-the-form")
  })

  it("a second call joins the one that is waiting", async () => {
    mocks.refresh.mockRejectedValueOnce(http(429, 30))
    const first = initAuth()
    await vi.advanceTimersByTimeAsync(10_000)
    const second = initAuth()

    await vi.advanceTimersByTimeAsync(20_000)
    await Promise.all([first, second])

    expect(mocks.refresh).toHaveBeenCalledTimes(2)
  })
})

describe("the rest is as it was", () => {
  it("a dead session clears auth at once", async () => {
    mocks.refresh.mockRejectedValueOnce(new SessionExpiredError())
    await initAuth()

    expect(auth()).toMatchObject({ isAuthenticated: false, isLoading: false, authExitReason: "expired" })
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["no connection", new Error("Network Error")],
    ["a 503", http(503)],
  ])("%s: two retries, then gives up without ending the session", async (_name, failure) => {
    mocks.refresh.mockRejectedValue(failure)
    const done = initAuth()

    // The login page shows after the first wait; the retries carry on behind it.
    await vi.advanceTimersByTimeAsync(999)
    expect(auth().isLoading).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(auth().isLoading).toBe(false)

    await vi.advanceTimersByTimeAsync(3_000)
    await done

    expect(mocks.refresh).toHaveBeenCalledTimes(3)
    expect(auth()).toMatchObject({ isLoading: false, isReconnecting: false, authExitReason: null })
  })
})
