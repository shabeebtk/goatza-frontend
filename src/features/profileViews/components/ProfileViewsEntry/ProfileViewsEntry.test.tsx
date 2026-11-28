// @vitest-environment jsdom
/** The entry on your own profile: the counts, the zero state, and nothing on an error. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import ProfileViewsEntry from "./ProfileViewsEntry"

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))

const renderEntry = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ProfileViewsEntry />
    </QueryClientProvider>
  )

const summary = (overrides = {}) => ({
  data: { data: { last_7_days: 3, last_90_days: 12, clubs_90_days: 2, locked: true, ...overrides } },
})

beforeEach(() => {
  mocks.get.mockReset()
  useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(cleanup)

describe("ProfileViewsEntry", () => {
  it("shows the 90-day count and the clubs, and links to the page", async () => {
    mocks.get.mockResolvedValue(summary())
    renderEntry()

    expect(screen.getByTestId("profile-views-entry-skeleton")).toBeTruthy()
    expect(await screen.findByText("12 profile views")).toBeTruthy()
    expect(screen.getByText("· last 90 days")).toBeTruthy()
    expect(screen.getByText("2 clubs")).toBeTruthy()
    expect(screen.getByRole("link").getAttribute("href")).toBe("/profile-views")
    expect(mocks.get).toHaveBeenCalledWith("/profile-views/summary", { actor: { type: "user" } })
  })

  it("leaves the clubs chip out when there were none, and says one view", async () => {
    mocks.get.mockResolvedValue(summary({ last_90_days: 1, clubs_90_days: 0 }))
    renderEntry()

    expect(await screen.findByText("1 profile view")).toBeTruthy()
    expect(screen.queryByText(/club/)).toBeNull()
  })

  it("says no views yet, and still links", async () => {
    mocks.get.mockResolvedValue(summary({ last_7_days: 0, last_90_days: 0, clubs_90_days: 0 }))
    renderEntry()

    expect(await screen.findByText("No profile views yet")).toBeTruthy()
    expect(screen.getByRole("link").getAttribute("href")).toBe("/profile-views")
  })

  it("renders nothing on an error", async () => {
    mocks.get.mockRejectedValue(new Error("500"))
    const { container } = renderEntry()

    await waitFor(() => expect(container.innerHTML).toBe(""))
  })

  it("asks nothing while acting as an org", () => {
    useAuthStore.setState({ actorType: "organization", actorId: "org-1" })
    renderEntry()
    expect(mocks.get).not.toHaveBeenCalled()
  })
})
