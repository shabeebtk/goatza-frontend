// @vitest-environment jsdom
/**
 * Announcements are for people on the posting. The logged-out /r/<id> page
 * used to ask anyway and get a 401 in every visitor's console; now nothing is
 * asked without a session.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }))

vi.mock("../services/announcements.api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchAnnouncementsApi: mocks.fetch,
}))

import { useAnnouncements } from "./useAnnouncements"

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
)

beforeEach(() => {
  mocks.fetch.mockReset()
  mocks.fetch.mockResolvedValue({ results: [] })
})

afterEach(cleanup)

describe("useAnnouncements", () => {
  it("asks nothing when logged out", async () => {
    useAuthStore.setState({ isAuthenticated: false } as never)

    renderHook(() => useAnnouncements("rec-1"), { wrapper })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it("asks when signed in", async () => {
    useAuthStore.setState({ isAuthenticated: true } as never)

    renderHook(() => useAnnouncements("rec-1"), { wrapper })

    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledWith("rec-1"))
  })

  it("still respects the caller's own enabled flag", async () => {
    useAuthStore.setState({ isAuthenticated: true } as never)

    renderHook(() => useAnnouncements("rec-1", false), { wrapper })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
})
