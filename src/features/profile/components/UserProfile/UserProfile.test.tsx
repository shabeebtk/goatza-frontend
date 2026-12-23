// @vitest-environment jsdom
/**
 * What a profile leaves out for somebody who runs a club: the age group and
 * the "add your sports" prompt describe a player. Decided by the role, so a
 * player with nothing filled in keeps both.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ profile: {} as Record<string, unknown>, sports: [] as unknown[] }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/services/navigation.service", () => ({
  useNavigation: () => ({ toMessage: () => "/m", toNetwork: () => "/n" }),
}))
vi.mock("@/features/profile/context/PublicProfileContext", () => ({
  usePublicProfile: () => null,
  usePublicSection: () => undefined,
}))
vi.mock("@/features/profile/hooks/useProfileQueries", () => ({
  useUserProfile: () => ({ data: mocks.profile, isLoading: false, isError: false }),
  useFollowUser: () => ({
    follow: { mutate: vi.fn(), isPending: false },
    unfollow: { mutate: vi.fn(), isPending: false },
  }),
}))
vi.mock("@/features/profile/hooks/useSportsQueries", () => ({
  useMyUserSports: () => ({ data: mocks.sports, isLoading: false }),
  useUserSportsByUsername: () => ({ data: mocks.sports, isLoading: false }),
  useSportsList: () => ({ data: [] }),
  useDeleteUserSport: () => ({ mutateAsync: vi.fn() }),
}))
vi.mock("@/features/profileViews/hooks/useProfileViews", () => ({ useRecordProfileView: vi.fn() }))
vi.mock("../YourPagesRow/YourPagesRow", () => ({ default: () => <p>Your pages row</p> }))

// Everything else on the page is somebody else's feature, with its own tests.
vi.mock("../PhotoEditModal/PhotoEditModal", () => ({ default: () => null }))
vi.mock("../EditProfileModal/EditProfileModal", () => ({ default: () => null }))
vi.mock("../UserSportsEditModal/UserSportsEditModal", () => ({ default: () => null }))
vi.mock("../ProfileShareMenu/ProfileShareMenu", () => ({ default: () => null }))
vi.mock("@/features/career/components/CareerSection/CareerSection", () => ({ default: () => null }))
vi.mock("@/features/squads/components/YourSquadsCard/YourSquadsCard", () => ({ default: () => null }))
vi.mock("@/features/achievements/components/AchievementsSection/AchievementsSection", () => ({
  default: () => null,
}))
vi.mock("@/features/matchDiary/components/MatchDiarySection/MatchDiarySection", () => ({ default: () => null }))
vi.mock("@/features/training/components/TrainingSection/TrainingSection", () => ({ default: () => null }))
vi.mock("@/features/badges/components/BadgesSection/BadgesSection", () => ({ default: () => null }))
vi.mock("@/features/moderation/components/BlockedProfileBanner/BlockedProfileBanner", () => ({
  default: () => null,
}))
vi.mock("@/features/highlights/components/HighlightsRail/HighlightsRail", () => ({ default: () => null }))
vi.mock("@/features/posts/components/PostsList/PostsList.tsx", () => ({ default: () => null }))
vi.mock("@/features/posts/components/CreatePostModal/CreatePostModal", () => ({ default: () => null }))
vi.mock("@/features/profileViews/components/ProfileViewsEntry/ProfileViewsEntry", () => ({ default: () => null }))
vi.mock("@/features/boosts/components/BoostEntry/BoostEntry", () => ({ default: () => null }))
vi.mock("@/features/scouting/components/WatchButton/WatchButton", () => ({ default: () => null }))

import UserProfile from "./UserProfile"

const show = (role: string, isOwn = true, extra: Record<string, unknown> = {}) => {
  mocks.profile = {
    id: "u1",
    username: "priya",
    name: "Priya Nair",
    role,
    birthdate: "1985-04-02",
    followers_count: "0",
    following_count: "0",
    connections_count: "0",
    location: null,
    ...extra,
  }
  return render(<UserProfile username="priya" isOwn={isOwn} />)
}

const NUDGE = "Add your sports to help scouts find you"

beforeEach(() => {
  mocks.sports = []
})

afterEach(cleanup)

describe("a club manager's own profile", () => {
  it("has no age group and no sports prompt, and shows their pages", () => {
    show("org_user")
    expect(screen.queryByTitle("Age group")).toBeNull()
    expect(screen.queryByText(NUDGE)).toBeNull()
    expect(screen.queryByRole("button", { name: "Add sport" })).toBeNull()
    expect(screen.getByText("Your pages row")).toBeTruthy()
  })

  it("keeps a sport they did add", () => {
    mocks.sports = [
      { id: "us1", sport: { id: "s1", name: "Football", icon_name: "" }, positions: [], attributes: [], is_primary: true },
    ]
    show("org_user")
    expect(screen.getByText("Football")).toBeTruthy()
  })
})

describe("somebody else's view of a club manager", () => {
  it("has no age group, and not the owner's pages row", () => {
    show("org_user", false)
    expect(screen.queryByTitle("Age group")).toBeNull()
    expect(screen.queryByText("Your pages row")).toBeNull()
  })
})

describe("every other role", () => {
  it.each(["player", "coach", "scout"])("a %s keeps both, with no pages row", (role) => {
    show(role)
    expect(screen.getByTitle("Age group").textContent).toBe("Senior")
    expect(screen.getByText(NUDGE)).toBeTruthy()
    expect(screen.queryByText("Your pages row")).toBeNull()
  })
})

describe("the cover", () => {
  it("no cover draws the pitch artwork in the cover's place", () => {
    const { container } = show("player", false)
    expect(container.querySelector("[data-default-art='cover']")).toBeTruthy()
    expect(container.querySelector("img[alt='Cover']")).toBeNull()
  })

  it("a cover photo draws no artwork", () => {
    const { container } = show("player", false, { cover_photo: "https://cdn.test/covers/me.webp" })
    expect(container.querySelector("img[alt='Cover']")).toBeTruthy()
    expect(container.querySelector("[data-default-art]")).toBeNull()
  })

  it("a cover photo that fails to load renders exactly as no cover", () => {
    const none = show("player", false).container.innerHTML
    cleanup()

    const { container } = show("player", false, { cover_photo: "https://cdn.test/covers/gone.webp" })
    const img = container.querySelector("img")
    expect(img?.getAttribute("alt")).toBe("Cover")

    fireEvent.error(img!)

    expect(container.querySelector("img")).toBeNull()
    expect(screen.queryByAltText("Cover")).toBeNull()
    expect(container.querySelector("[data-default-art='cover']")).toBeTruthy()
    expect(container.innerHTML).toBe(none)
  })
})
