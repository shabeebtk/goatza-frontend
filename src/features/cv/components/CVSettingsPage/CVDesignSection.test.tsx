// @vitest-environment jsdom
/**
 * Settings → Sports CV → Design: the picker and the mark switch.
 *
 * Locked (no person.cv_designs): Pitch, Minimal and hiding the mark open the
 * upgrade sheet and send nothing; the picker shows what the CV shows, and a
 * stored Pro choice is named as waiting. Unlocked: an optimistic PATCH, rolled
 * back with a toast when it fails.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"
import type { CVSettings } from "../../services/cv.api"
import CVSettingsPage from "./CVSettingsPage"
import { lockedDesignLine } from "./CVDesignSection"

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  toast: vi.fn(),
}))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, patch: mocks.patch } }))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui", () => ({ BackHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/features/settings/components/SettingsMenu/ProfileLinkRow", () => ({
  default: ({ url }: { url: string }) => <span>{url}</span>,
}))
vi.mock("@/features/plans/hooks/usePlans", () => ({
  useEntitlements: () => ({ data: undefined }),
  featureOf: () => undefined,
}))

function settings(overrides: Partial<CVSettings> = {}): CVSettings {
  return {
    is_enabled: true,
    show_contact: false,
    show_attributes: true,
    show_career: true,
    show_achievements: true,
    show_highlights: true,
    views_count: 0,
    username: "asha",
    is_public_profile: true,
    updated_at: "2026-11-27T10:00:00Z",
    design: "classic",
    show_branding: true,
    effective_design: "classic",
    effective_show_branding: true,
    designs_locked: false,
    ...overrides,
  }
}

const renderPage = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
    >
      <CVSettingsPage />
    </QueryClientProvider>
  )

const radio = (name: RegExp) => screen.getByRole("radio", { name })
const mark = () => screen.getByRole("switch", { name: /Made with Goatza/ })

/** The cards render disabled while the first fetch is in flight. */
const loaded = () =>
  waitFor(() => expect((radio(/Pitch/) as HTMLButtonElement).disabled).toBe(false))

beforeEach(() => {
  mocks.get.mockReset()
  mocks.patch.mockReset()
  mocks.toast.mockReset()
  useUpgradeSheetStore.setState({ payload: null })
  useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(() => cleanup())

describe("locked (no person.cv_designs)", () => {
  it("opens the upgrade sheet for Pitch and Minimal and sends nothing", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings({ designs_locked: true }) } })
    renderPage()
    await loaded()

    fireEvent.click(radio(/Pitch/))
    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.cv_designs")

    useUpgradeSheetStore.setState({ payload: null })
    fireEvent.click(radio(/Minimal/))
    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.cv_designs")

    expect(mocks.patch).not.toHaveBeenCalled()
    expect(radio(/Classic/).getAttribute("aria-checked")).toBe("true")
  })

  it("carries a PRO badge on Pitch, Minimal and the mark, never on Classic", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings({ designs_locked: true }) } })
    renderPage()
    await loaded()

    expect(radio(/Pitch/).querySelector('[aria-label="Goatza Pro"]')).not.toBeNull()
    expect(radio(/Minimal/).querySelector('[aria-label="Goatza Pro"]')).not.toBeNull()
    expect(radio(/Classic/).querySelector('[aria-label="Goatza Pro"]')).toBeNull()
    expect(screen.getAllByLabelText("Goatza Pro")).toHaveLength(3)
  })

  it("opens the sheet instead of hiding the mark, and shows the mark the CV shows", async () => {
    // Stored off from a Pro month: the CV shows the mark, so the switch is on.
    mocks.get.mockResolvedValue({
      data: { data: settings({ designs_locked: true, show_branding: false, effective_show_branding: true }) },
    })
    renderPage()
    await loaded()

    expect(mark().getAttribute("aria-checked")).toBe("true")
    fireEvent.click(mark())

    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.cv_designs")
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it("says a stored Pro design is waiting, and that the CV shows Classic", async () => {
    mocks.get.mockResolvedValue({
      data: { data: settings({ designs_locked: true, design: "pitch", effective_design: "classic" }) },
    })
    renderPage()

    expect(
      await screen.findByText("Your Pitch design comes back with Pro. Your CV shows Classic for now.")
    ).toBeTruthy()
    expect(radio(/Classic/).getAttribute("aria-checked")).toBe("true")
    expect(radio(/Pitch/).getAttribute("aria-checked")).toBe("false")
  })

  it("names no waiting design when the stored one is Classic", () => {
    expect(lockedDesignLine("classic")).toBeNull()
    expect(lockedDesignLine("minimal")).toBe(
      "Your Minimal design comes back with Pro. Your CV shows Classic for now."
    )
  })
})

describe("unlocked", () => {
  it("saves a design optimistically", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings() } })
    mocks.patch.mockReturnValue(new Promise(() => {}))
    renderPage()
    await loaded()

    expect(screen.queryByLabelText("Goatza Pro")).toBeNull()
    fireEvent.click(radio(/Minimal/))

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/user/cv/settings", { design: "minimal" }))
    await waitFor(() => expect(radio(/Minimal/).getAttribute("aria-checked")).toBe("true"))
    expect(useUpgradeSheetStore.getState().payload).toBeNull()
  })

  it("puts the design back and says so when the save fails", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings() } })
    mocks.patch.mockRejectedValue(new Error("network down"))
    renderPage()
    await loaded()

    fireEvent.click(radio(/Pitch/))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalled())
    expect(mocks.toast.mock.calls[0][0]).toMatchObject({
      title: "Couldn't update your CV setting",
      variant: "error",
    })
    await waitFor(() => expect(radio(/Classic/).getAttribute("aria-checked")).toBe("true"))
  })

  it("turns the mark off with a PATCH", async () => {
    const saved = { data: { data: settings({ show_branding: false, effective_show_branding: false }) } }
    // The refetch after the save reads what the server now holds.
    mocks.get.mockResolvedValueOnce({ data: { data: settings() } }).mockResolvedValue(saved)
    mocks.patch.mockResolvedValue(saved)
    renderPage()
    await loaded()

    fireEvent.click(mark())

    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/user/cv/settings", { show_branding: false }))
    await waitFor(() => expect(mark().getAttribute("aria-checked")).toBe("false"))
  })

  it("lets a locked account go back to Classic and the mark on", async () => {
    mocks.get.mockResolvedValue({
      data: {
        data: settings({
          designs_locked: true,
          design: "pitch",
          effective_design: "pitch",
          show_branding: false,
          effective_show_branding: false,
        }),
      },
    })
    mocks.patch.mockReturnValue(new Promise(() => {}))
    renderPage()
    await loaded()

    fireEvent.click(radio(/Classic/))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/user/cv/settings", { design: "classic" }))

    fireEvent.click(mark())
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/user/cv/settings", { show_branding: true }))
    expect(useUpgradeSheetStore.getState().payload).toBeNull()
  })
})
