// @vitest-environment jsdom
/**
 * The profile-view tracker (once per actor + username per page session, fire
 * and forget), the rule for when a profile open is recorded at all, and the
 * private-browsing switch (optimistic, rolled back with a toast).
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import { BrowsePrivatelyRow } from "../components/ProfileViewsPage/ProfileViewsPage"
import { canRecordProfileView } from "../recordRule"
import { resetRecordedProfileViews, useRecordProfileView } from "./useProfileViews"

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  toast: vi.fn(),
}))

vi.mock("@/core/api/axios", () => ({
  default: { get: mocks.get, post: mocks.post, patch: mocks.patch },
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({
  useToast: () => ({ show: mocks.toast }),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/profile-views",
  useSearchParams: () => new URLSearchParams(),
}))

function Probe({ username, enabled }: { username: string; enabled: boolean }) {
  useRecordProfileView(username, enabled)
  return null
}

const asPerson = () =>
  useAuthStore.setState({
    user: { id: "user-1", role: "player" } as never,
    actorType: "user",
    actorId: null,
  })

beforeEach(() => {
  resetRecordedProfileViews()
  mocks.get.mockReset()
  mocks.post.mockReset()
  mocks.patch.mockReset()
  mocks.toast.mockReset()
  mocks.post.mockResolvedValue({ data: { data: { recorded: true } } })
  asPerson()
})

afterEach(cleanup)

describe("useRecordProfileView", () => {
  it("fires once for the same username, through rerenders and remounts", () => {
    const { rerender, unmount } = render(<Probe username="rahul" enabled />)
    rerender(<Probe username="rahul" enabled />)
    unmount()
    render(<Probe username="Rahul" enabled />)

    expect(mocks.post).toHaveBeenCalledTimes(1)
    expect(mocks.post).toHaveBeenCalledWith("/profile-views/record", { username: "rahul" })
  })

  it("fires again for another username, and for another actor", () => {
    const { rerender } = render(<Probe username="rahul" enabled />)
    rerender(<Probe username="meera" enabled />)
    expect(mocks.post).toHaveBeenCalledTimes(2)

    // The same person, now acting as their club: a different viewer.
    useAuthStore.setState({ actorType: "organization", actorId: "org-1" })
    rerender(<Probe username="rahul" enabled />)
    expect(mocks.post).toHaveBeenCalledTimes(3)
    // Sent as the active actor: no actor override on the request.
    expect(mocks.post).toHaveBeenLastCalledWith("/profile-views/record", { username: "rahul" })
  })

  it("never fires while disabled", () => {
    render(<Probe username="rahul" enabled={false} />)
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it("a failure shows nothing and does not throw", async () => {
    mocks.post.mockRejectedValue(new Error("offline"))
    render(<Probe username="rahul" enabled />)

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(mocks.toast).not.toHaveBeenCalled()
    expect(document.body.textContent).toBe("")
  })
})

describe("canRecordProfileView", () => {
  const someone = { relationship: { is_me: false, is_blocked_by_me: false } }

  it("records a loaded profile that is somebody else's", () => {
    expect(canRecordProfileView(someone, { isPublicView: false, isOwn: false })).toBe(true)
  })

  it("never records your own profile", () => {
    expect(
      canRecordProfileView({ relationship: { is_me: true } }, { isPublicView: false, isOwn: false })
    ).toBe(false)
    expect(canRecordProfileView(someone, { isPublicView: false, isOwn: true })).toBe(false)
  })

  it("never records the logged-out public view", () => {
    expect(canRecordProfileView(someone, { isPublicView: true, isOwn: false })).toBe(false)
  })

  it("never records a profile you blocked, or one that hasn't loaded", () => {
    expect(
      canRecordProfileView({ is_blocked_by_me: true }, { isPublicView: false, isOwn: false })
    ).toBe(false)
    expect(
      canRecordProfileView(
        { relationship: { is_me: false, is_blocked_by_me: true } },
        { isPublicView: false, isOwn: false }
      )
    ).toBe(false)
    expect(canRecordProfileView(undefined, { isPublicView: false, isOwn: false })).toBe(false)
  })
})

describe("Browse privately", () => {
  const renderRow = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
      >
        <BrowsePrivatelyRow />
      </QueryClientProvider>
    )

  it("moves at once and saves as the person", async () => {
    mocks.get.mockResolvedValue({ data: { data: { private_browsing: false } } })
    mocks.patch.mockResolvedValue({ data: { data: { private_browsing: true } } })
    renderRow()

    const toggle = await screen.findByRole("switch", { name: "Browse privately" })
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    fireEvent.click(toggle)

    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"))
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith(
        "/profile-views/settings",
        { private_browsing: true },
        { actor: { type: "user" } }
      )
    )
    expect(mocks.get).toHaveBeenCalledWith("/profile-views/settings", { actor: { type: "user" } })
  })

  it("rolls back and says so when the server refuses", async () => {
    mocks.get.mockResolvedValue({ data: { data: { private_browsing: false } } })
    let reject: (reason: unknown) => void = () => {}
    mocks.patch.mockImplementation(() => new Promise((_, no) => { reject = no }))
    renderRow()

    const toggle = await screen.findByRole("switch", { name: "Browse privately" })
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    fireEvent.click(toggle)
    // Moved while the request is still waiting for an answer.
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"))

    reject(new Error("500"))
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"))
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "error" }))
  })

  it("names the person's own kind in the description", async () => {
    useAuthStore.setState({ user: { id: "user-1", role: "coach" } as never })
    mocks.get.mockResolvedValue({ data: { data: { private_browsing: false } } })
    renderRow()

    expect(
      await screen.findByText("People you view see 'A coach from Kerala' instead of your name")
    ).toBeTruthy()
  })
})
