// @vitest-environment jsdom
/**
 * Settings: no "Browse profiles privately" any more (removed on purpose,
 * 16 Dec 2026), the Notifications row for a player or for someone who handles
 * enquiries, and "Show badges on my profile" for a player, right after
 * Training.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import SettingsPage from "./SettingsPage"

const mocks = vi.hoisted(() => ({ profile: null as unknown, profileViewsLoaded: false }))

vi.mock("@/shared/components/ui", () => ({ BackHeader: () => null }))
vi.mock("@/features/auth/hooks/useLogout", () => ({ LOGOUT_CONFIRM: {}, useLogout: () => vi.fn() }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({ default: () => null }))
vi.mock("@/features/support/components/ProblemReportSheet/ProblemReportSheet", () => ({ default: () => null }))
vi.mock("@/features/profile/hooks/useProfileQueries", () => ({ useMyProfile: () => ({ data: mocks.profile }) }))
vi.mock("./hooks/usePrivacySettings", () => ({
  useTogglePublicProfile: () => ({ isPending: false, mutate: vi.fn() }),
}))
// A factory only runs when something imports the module, so this flag says
// whether anything on the page still reaches for the profile-view hooks or
// their api (the old private-browsing read lived there).
vi.mock("@/features/profileViews/hooks/useProfileViews", () => {
  mocks.profileViewsLoaded = true
  return {}
})
vi.mock("@/features/profileViews/services/profileViews.api", () => {
  mocks.profileViewsLoaded = true
  return {}
})
vi.mock("@/features/legal/components/LegalSettingsSection", () => ({ default: () => null }))
vi.mock("@/features/plans/components/PlanSettingsRow/PlanSettingsRow", () => ({ default: () => null }))
vi.mock("@/features/boosts/components/BoostsSettingsRow/BoostsSettingsRow", () => ({ default: () => null }))
vi.mock("@/features/badges/hooks/useBadges", () => ({
  useBadgeSettings: () => ({ data: { show_on_profile: true } }),
  useUpdateBadgeSettings: () => ({ isPending: false, mutate: vi.fn() }),
}))
vi.mock("./components/DeleteAccountSection/DeleteAccountSection", () => ({ default: () => null }))
vi.mock("./components/SettingsMenu/ProfileLinkRow", () => ({ default: () => null }))
vi.mock("./components/SettingsMenu/InstallAppRow", () => ({ default: () => null }))
vi.mock("./components/SettingsMenu/SettingsMenu", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SettingsRows: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SettingsActionRow: () => null,
  SettingsChoiceRow: () => null,
  SettingsRow: ({ href, label }: { href: string; label: string }) => <a href={href}>{label}</a>,
  SettingsToggleRow: ({ label, description }: { label: string; description: string }) => (
    <button type="button" title={description}>{label}</button>
  ),
}))

const ENQUIRIES = { id: "org-1", name: "Tigers", my_permissions: ["enquiries.manage"] }
const OTHER = { id: "org-2", name: "Kickers", my_permissions: ["members.view"] }

const notificationsRow = () => screen.queryByRole("link", { name: "Notifications" })

beforeEach(() => {
  mocks.profile = { username: "me", role: "player", is_public_profile: true }
  useAuthStore.setState({
    user: { id: "user-1", role: "player" } as never,
    actorType: "user",
    actorId: null,
    organizations: [],
  })
})

afterEach(cleanup)

describe("SettingsPage", () => {
  it("has no Browse profiles privately row for a person, and reads no view settings", () => {
    render(<SettingsPage />)

    expect(screen.queryByRole("button", { name: "Browse profiles privately" })).toBeNull()
    expect(screen.queryByText(/privately/i)).toBeNull()
    expect(mocks.profileViewsLoaded).toBe(false)
  })

  it("has none while acting as an org either", () => {
    useAuthStore.setState({ actorType: "organization", actorId: "org-1" })
    render(<SettingsPage />)

    expect(screen.queryByText(/privately/i)).toBeNull()
    expect(mocks.profileViewsLoaded).toBe(false)
  })

  it("shows Notifications to a player who handles no enquiries", () => {
    render(<SettingsPage />)
    expect(notificationsRow()?.getAttribute("href")).toBe("/settings/notifications")
  })

  it("shows Notifications to someone who handles enquiries", () => {
    mocks.profile = { username: "coach", role: "coach", is_public_profile: true }
    useAuthStore.setState({ user: { id: "user-1", role: "coach" } as never, organizations: [ENQUIRIES] as never })
    render(<SettingsPage />)
    expect(notificationsRow()).toBeTruthy()
  })

  it("hides Notifications from a coach who handles no enquiries", () => {
    mocks.profile = { username: "coach", role: "coach", is_public_profile: true }
    useAuthStore.setState({ user: { id: "user-1", role: "coach" } as never, organizations: [OTHER] as never })
    render(<SettingsPage />)
    expect(notificationsRow()).toBeNull()
  })

  it("shows Show badges on my profile to a player, right after Training", () => {
    render(<SettingsPage />)

    const badges = screen.getByRole("button", { name: "Show badges on my profile" })
    expect(badges.getAttribute("title")).toBe("Signed-in people see the badges you've earned")
    const training = screen.getByRole("link", { name: "Training" })
    expect(training.compareDocumentPosition(badges) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // And straight after it: Blocked accounts, the next row, still follows.
    const blocked = screen.getByRole("link", { name: "Blocked accounts" })
    expect(badges.compareDocumentPosition(blocked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("never shows the badges row to a coach", () => {
    mocks.profile = { username: "coach", role: "coach", is_public_profile: true }
    useAuthStore.setState({ user: { id: "user-1", role: "coach" } as never })
    render(<SettingsPage />)
    expect(screen.queryByRole("button", { name: "Show badges on my profile" })).toBeNull()
  })
})
