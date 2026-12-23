// @vitest-environment jsdom
/**
 * Settings → Appearance → Theme: Light, Dark and System, with the real choice
 * row (SettingsPage.test.tsx stubs it out). Picking System stores "system" and
 * puts the phone's answer, never "system", on <html>.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import { THEME_STORAGE_KEY, useThemeStore } from "@/store/theme.store"
import SettingsPage from "./SettingsPage"

const mocks = vi.hoisted(() => ({ profile: null as unknown }))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui", () => ({ BackHeader: () => null }))
vi.mock("@/features/auth/hooks/useLogout", () => ({ LOGOUT_CONFIRM: {}, useLogout: () => vi.fn() }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({ default: () => null }))
vi.mock("@/features/support/components/ProblemReportSheet/ProblemReportSheet", () => ({ default: () => null }))
vi.mock("@/features/profile/hooks/useProfileQueries", () => ({ useMyProfile: () => ({ data: mocks.profile }) }))
vi.mock("./hooks/usePrivacySettings", () => ({
  useTogglePublicProfile: () => ({ isPending: false, mutate: vi.fn() }),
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
// Everything but the choice row is stubbed; SettingsChoiceRow is the real one.
vi.mock("./components/SettingsMenu/SettingsMenu", async (importOriginal) => {
  const real = await importOriginal<typeof import("./components/SettingsMenu/SettingsMenu")>()
  return {
    SettingsSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SettingsRows: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SettingsActionRow: () => null,
    SettingsChoiceRow: real.SettingsChoiceRow,
    SettingsRow: ({ href, label }: { href: string; label: string }) => <a href={href}>{label}</a>,
    SettingsToggleRow: ({ label }: { label: string }) => <button type="button">{label}</button>,
  }
})

const themeGroup = () => screen.getByRole("radiogroup", { name: "Theme" })

beforeEach(() => {
  localStorage.clear()
  mocks.profile = { username: "me", role: "player", is_public_profile: true }
  useAuthStore.setState({
    user: { id: "user-1", role: "player" } as never,
    actorType: "user",
    actorId: null,
    organizations: [],
  })
  useThemeStore.getState().setTheme("light")
  // A dark phone: picking System must land on dark.
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })))
})

afterEach(() => {
  // Back to light first, so the store lets go of the stubbed media query.
  useThemeStore.getState().setTheme("light")
  cleanup()
  vi.unstubAllGlobals()
})

describe("SettingsPage · Theme", () => {
  it("offers Light, Dark and System, with Light chosen by default", () => {
    render(<SettingsPage />)

    const options = within(themeGroup()).getAllByRole("radio")
    expect(options.map((option) => option.textContent)).toEqual(["Light", "Dark", "System"])
    expect(within(themeGroup()).getByRole("radio", { name: "Light" }).getAttribute("aria-checked")).toBe("true")
  })

  it('saves "system" and shows the phone\'s theme', () => {
    render(<SettingsPage />)

    fireEvent.click(within(themeGroup()).getByRole("radio", { name: "System" }))

    expect(useThemeStore.getState().theme).toBe("system")
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) ?? "null")).toMatchObject({
      state: { theme: "system" },
    })
    expect(document.documentElement.dataset.theme).toBe("dark")
    expect(within(themeGroup()).getByRole("radio", { name: "System" }).getAttribute("aria-checked")).toBe("true")
  })
})
