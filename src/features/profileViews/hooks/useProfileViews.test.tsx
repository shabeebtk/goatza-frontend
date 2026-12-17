// @vitest-environment jsdom
/**
 * The profile-view tracker (once per actor + username per page session, fire
 * and forget) and the rule for when a profile open is recorded at all. The
 * private-browsing switch was removed on purpose (16 Dec 2026), so it has no
 * tests here any more.
 */

import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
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
