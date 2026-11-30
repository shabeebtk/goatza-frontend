// @vitest-environment jsdom
/** The workspace's guard: who gets in, the calm state, and the wait. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import ScoutsOnly, { NOT_A_SCOUT_SENTENCE } from "./ScoutsOnly"

const mocks = vi.hoisted(() => ({ push: vi.fn(), switchToUser: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }) }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))

const as = (role: string | null, actorType = "user", isLoading = false) =>
  useAuthStore.setState({
    user: role ? ({ id: "u1", role } as never) : null,
    actorType,
    isLoading,
    switchToUser: mocks.switchToUser,
  } as never)

const renderGuard = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ScoutsOnly title="Scouting">
        <p>The workspace</p>
      </ScoutsOnly>
    </QueryClientProvider>
  )

beforeEach(() => {
  mocks.push.mockClear()
  mocks.switchToUser.mockClear()
})

afterEach(cleanup)

describe("ScoutsOnly", () => {
  it.each(["coach", "scout"])("lets a %s acting as themselves through", (role) => {
    as(role)
    renderGuard()
    expect(screen.getByText("The workspace")).toBeTruthy()
  })

  it.each(["player", "org_user"])("shows a %s the calm state with Home, never the page", (role) => {
    as(role)
    renderGuard()
    expect(screen.queryByText("The workspace")).toBeNull()
    expect(screen.getByText(NOT_A_SCOUT_SENTENCE)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Switch to your account" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Home" }))
    expect(mocks.push).toHaveBeenCalledWith("/home")
  })

  it("offers an org actor the switch to their own account", () => {
    as("scout", "organization")
    renderGuard()
    expect(screen.queryByText("The workspace")).toBeNull()
    expect(screen.getByText(NOT_A_SCOUT_SENTENCE)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Switch to your account" }))
    expect(mocks.switchToUser).toHaveBeenCalledTimes(1)
  })

  it("waits while the session resolves: neither the page nor the refusal", () => {
    as(null, "user", true)
    renderGuard()
    expect(screen.queryByText("The workspace")).toBeNull()
    expect(screen.queryByText(NOT_A_SCOUT_SENTENCE)).toBeNull()
    expect(screen.getByLabelText("Loading Scouting").getAttribute("aria-busy")).toBe("true")
  })
})
