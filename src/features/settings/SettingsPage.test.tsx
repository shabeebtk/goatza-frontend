// @vitest-environment jsdom
/**
 * Settings: "Browse profiles privately" for persons only, the
 * Notifications row for a player or for someone who handles enquiries, and
 * "Show badges on my profile" for a player, right after Training.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import SettingsPage from "./SettingsPage"

const mocks = vi.hoisted(() => ({ profile: null as unknown, viewSettings: vi.fn() }))

vi.mock("@/shared/components/ui", () => ({ BackHeader: () => null }))
vi.mock("@/features/auth/hooks/useLogout", () => ({ LOGOUT_CONFIRM: {}, useLogout: () => vi.fn() }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({ default: () => null }))
vi.mock("@/features/support/components/ProblemReportSheet/ProblemReportSheet", () => ({ default: () => null }))
vi.mock("@/features/profile/hooks/useProfileQueries", () => ({ useMyProfile: () => ({ data: mocks.profile }) }))
vi.mock("./hooks/usePrivacySettings", () => ({
  useTogglePublicProfile: () => ({ isPending: false, mutate: vi.fn() }),
}))
vi.mock("@/features/profileViews/hooks/useProfileViews", () => ({
  useProfileViewSettings: (enabled: boolean) => {
    mocks.viewSettings(enabled)
    return { data: { private_browsing: false } }
  },
  useSetPrivateBrowsing: () => ({ isPending: false, mutate: vi.fn() }),
}))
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
  mocks.viewSettings.mockReset()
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
  it("shows Browse profiles privately to a person, in their own kind", () => {
    render(<SettingsPage />)

    const row = screen.getByRole("button", { name: "Browse profiles privately" })
    expect(row.getAttribute("title")).toBe(
      "People you view see 'A player from Kerala' instead of your name"
    )
    expect(mocks.viewSettings).toHaveBeenCalledWith(true)
  })

  it("never shows it while acting as an org, and never reads it", () => {
    useAuthStore.setState({ actorType: "organization", actorId: "org-1" })
    render(<SettingsPage />)

    expect(screen.queryByRole("button", { name: "Browse profiles privately" })).toBeNull()
    expect(mocks.viewSettings).toHaveBeenCalledWith(false)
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
    const browse = screen.getByRole("button", { name: "Browse profiles privately" })
    expect(badges.compareDocumentPosition(browse) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("never shows the badges row to a coach", () => {
    mocks.profile = { username: "coach", role: "coach", is_public_profile: true }
    useAuthStore.setState({ user: { id: "user-1", role: "coach" } as never })
    render(<SettingsPage />)
    expect(screen.queryByRole("button", { name: "Show badges on my profile" })).toBeNull()
  })
})
