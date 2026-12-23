// @vitest-environment jsdom

/**
 * The profile's ⋯ menu offers "Player card" to one person: a player on their
 * own profile, signed in as themselves. It is drawn from their own match diary,
 * which nobody else has (and the route refuses anyone else anyway).
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useMatchShareStore } from "@/features/matchDiary/store/matchShare.store"
import type { ShareTarget } from "@/features/messages/services/conversations.api"
import { useAuthStore } from "@/store/auth.store"

import ProfileShareMenu from "./ProfileShareMenu"

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: vi.fn() }) }))
vi.mock("@/features/cv/hooks/useCVSettings", () => ({ useCVSettings: () => ({ data: undefined }) }))
vi.mock("@/features/cv/services/cv.api", () => ({ cvUrl: (username: string) => `/cv/${username}` }))
vi.mock("@/features/cv/components/CVQrSheet/CVQrSheet", () => ({ default: () => null }))
vi.mock("@/features/messages/components/ShareSheet/ShareSheet", () => ({ default: () => null }))
vi.mock("@/features/profile/components/ProfileSharePreview/ProfileSharePreview", () => ({ default: () => null }))
vi.mock("@/features/profile/components/ShareCardSheet/ShareCardSheet", () => ({ default: () => null }))
vi.mock("@/features/moderation/components/BlockConfirmSheet/BlockConfirmSheet", () => ({ default: () => null }))
vi.mock("@/features/moderation/components/ReportSheet/ReportSheet", () => ({ default: () => null }))

const PERSON: ShareTarget = { type: "user", id: "user-1" }
const CLUB: ShareTarget = { type: "organization", id: "org-1" }

const signedInAs = (role: string, actorType: "user" | "organization" = "user") =>
  useAuthStore.setState({ user: { id: "user-1", role } as never, actorType })

const openMenu = ({ target = PERSON, isOwnProfile = true } = {}) => {
  render(
    <ProfileShareMenu
      target={target}
      username="arjun_10"
      name="Arjun Menon"
      isOwnProfile={isOwnProfile}
      targetId={target.id}
    />
  )
  fireEvent.click(screen.getByRole("button", { name: "More options for Arjun Menon" }))
}

const playerCardItem = () => screen.queryByRole("menuitem", { name: "Player card" })

beforeEach(() => {
  useMatchShareStore.setState({ target: null })
  signedInAs("player")
})

afterEach(() => {
  cleanup()
  useAuthStore.setState({ user: null, actorType: "user" })
})

describe("Player card", () => {
  it("is on a player's own profile, and opens this year's card", () => {
    openMenu()
    const item = playerCardItem()
    expect(item).toBeTruthy()

    fireEvent.click(item!)
    expect(useMatchShareStore.getState().target).toEqual({
      kind: "player",
      season: new Date().getFullYear(),
    })
    // The menu closes behind it (playing its exit: inert until it unmounts).
    expect(screen.getByRole("menu").hasAttribute("inert")).toBe(true)
  })

  it("is not on somebody else's profile", () => {
    openMenu({ isOwnProfile: false })
    expect(screen.getByRole("menu")).toBeTruthy()
    expect(playerCardItem()).toBeNull()
  })

  it("is not on an organization's profile", () => {
    openMenu({ target: CLUB })
    expect(playerCardItem()).toBeNull()
  })

  it("is not there while acting as a club, or for a coach's own profile", () => {
    signedInAs("player", "organization")
    openMenu()
    expect(playerCardItem()).toBeNull()
    cleanup()

    signedInAs("coach")
    openMenu()
    expect(playerCardItem()).toBeNull()
  })
})
