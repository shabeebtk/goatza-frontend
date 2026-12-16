// @vitest-environment jsdom
/**
 * The one way to act as another account: the store first (its headers go on
 * every request from here on), then the cache, then the route.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

const mocks = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }))

import { useSwitchAccount } from "./useSwitchAccount"

const CLUB = { id: "org-1", name: "Kannur FC", username: "kannurfc" }

let client: QueryClient

const switcher = () =>
  renderHook(() => useSwitchAccount(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  }).result.current

beforeEach(() => {
  mocks.push.mockReset()
  client = new QueryClient()
  client.setQueryData(["feed"], ["the old account's rows"])
  useAuthStore.setState({
    user: { id: "u1", name: "Priya" },
    organizations: [CLUB],
    actorType: "user",
    actorId: null,
  } as never)
})

afterEach(cleanup)

describe("useSwitchAccount", () => {
  it("acts as the club, drops the old account's cache, and opens its dashboard", () => {
    switcher().toOrganization("org-1")

    expect(useAuthStore.getState().actorType).toBe("organization")
    expect(useAuthStore.getState().actorId).toBe("org-1")
    expect(client.getQueryData(["feed"])).toBeUndefined()
    expect(mocks.push).toHaveBeenCalledWith("/organization/admin/org-1/dashboard")
  })

  it("goes back to the person, on Home", () => {
    const { toUser, toOrganization } = switcher()
    toOrganization("org-1")
    client.setQueryData(["feed"], ["the club's rows"])
    toUser()

    expect(useAuthStore.getState().actorType).toBe("user")
    expect(client.getQueryData(["feed"])).toBeUndefined()
    expect(mocks.push).toHaveBeenLastCalledWith("/home")
  })

  it("lands on the page it is asked for", () => {
    const { toUser, toOrganization } = switcher()
    toOrganization("org-1", "/organization/admin/org-1/notifications")
    expect(mocks.push).toHaveBeenLastCalledWith("/organization/admin/org-1/notifications")
    toUser("/notifications")
    expect(mocks.push).toHaveBeenLastCalledWith("/notifications")
  })
})
