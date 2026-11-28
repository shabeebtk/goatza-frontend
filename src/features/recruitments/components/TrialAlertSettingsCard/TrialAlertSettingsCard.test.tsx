// @vitest-environment jsdom
/**
 * Trial alerts: the switch and the radius chips (off while alerts are off),
 * optimistic with an invalid_radius rollback, and the delivery line.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { entitlements } from "@/features/plans/testing"
import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"
import TrialAlertSettingsCard from "./TrialAlertSettingsCard"

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  toast: vi.fn(),
  entitlements: undefined as unknown,
}))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, patch: mocks.patch } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/features/plans/hooks/usePlans", () => ({
  useEntitlements: () => ({ data: mocks.entitlements }),
}))

const settings = (overrides = {}) => ({
  enabled: true,
  radius_km: 50,
  radius_choices: [10, 25, 50, 100],
  delivery: "daily",
  digest_time_label: "6:30 pm",
  ...overrides,
})

const renderCard = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
    >
      <TrialAlertSettingsCard />
    </QueryClientProvider>
  )

const chip = (km: number) => screen.getByRole("button", { name: `Within ${km} km` }) as HTMLButtonElement

beforeEach(() => {
  mocks.get.mockReset()
  mocks.patch.mockReset()
  mocks.toast.mockReset()
  mocks.entitlements = entitlements({
    account: { type: "person", id: "user-1" },
    plan: { key: "player_free", name: "Free", tier: "free", is_default: true },
    features: [
      {
        key: "person.instant_trial_alerts",
        name: "Instant trial alerts",
        kind: "switch",
        unit: "",
        available: true,
        enforced: true,
        enabled: false,
        limit: null,
        used: null,
        message: "Instant trial alerts are part of Player Pro.",
        upgrade: null,
      },
    ],
  })
  useUpgradeSheetStore.setState({ payload: null })
  useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
})

afterEach(cleanup)

describe("TrialAlertSettingsCard", () => {
  it("shows the switch, the radius chips and reads as the person", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings() } })
    renderCard()

    const toggle = await screen.findByRole("switch", { name: "New trial alerts" })
    expect(toggle.getAttribute("aria-checked")).toBe("true")
    expect(
      screen.getByText("When a club posts a trial that fits your sport, age and position")
    ).toBeTruthy()
    expect(chip(50).getAttribute("aria-pressed")).toBe("true")
    expect(chip(10).getAttribute("aria-pressed")).toBe("false")
    expect(mocks.get).toHaveBeenCalledWith("/recruitments/alerts/settings", { actor: { type: "user" } })
  })

  it("turning alerts off disables the chips at once", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings() } })
    mocks.patch.mockResolvedValue({ data: { data: settings({ enabled: false }) } })
    renderCard()

    fireEvent.click(await screen.findByRole("switch", { name: "New trial alerts" }))

    await waitFor(() => expect(chip(25).disabled).toBe(true))
    expect(mocks.patch).toHaveBeenCalledWith(
      "/recruitments/alerts/settings",
      { enabled: false },
      { actor: { type: "user" } }
    )
    expect(screen.getByText("Turn alerts on to choose a distance.")).toBeTruthy()
  })

  it("a radius moves at once, and invalid_radius puts it back with a toast", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings() } })
    let reject: (reason: unknown) => void = () => {}
    mocks.patch.mockImplementation(() => new Promise((_, no) => { reject = no }))
    renderCard()

    await screen.findByRole("switch", { name: "New trial alerts" })
    fireEvent.click(chip(25))
    await waitFor(() => expect(chip(25).getAttribute("aria-pressed")).toBe("true"))
    expect(mocks.patch).toHaveBeenCalledWith(
      "/recruitments/alerts/settings",
      { radius_km: 25 },
      { actor: { type: "user" } }
    )

    reject({ response: { status: 400, data: { data: { code: "invalid_radius" } } } })
    await waitFor(() => expect(chip(50).getAttribute("aria-pressed")).toBe("true"))
    expect(chip(25).getAttribute("aria-pressed")).toBe("false")
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Pick one of the distances shown", variant: "error" })
    )
  })

  it("daily: the summary time and the way to Pro", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings() } })
    renderCard()

    expect(await screen.findByText("You get one summary a day at 6:30 pm.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Get them instantly with Pro" }))

    const payload = useUpgradeSheetStore.getState().payload
    expect(payload?.feature).toBe("person.instant_trial_alerts")
    expect(payload?.message).toBe("Instant trial alerts are part of Player Pro.")
  })

  it("instant: says so, with the Pro badge and no upgrade link", async () => {
    mocks.get.mockResolvedValue({ data: { data: settings({ delivery: "instant" }) } })
    renderCard()

    expect(await screen.findByText(/You get these instantly\./)).toBeTruthy()
    expect(screen.getByRole("img", { name: "Goatza Pro" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Get them instantly with Pro" })).toBeNull()
  })

  it("a failed read offers a retry", async () => {
    mocks.get.mockRejectedValue(new Error("500"))
    renderCard()

    expect(await screen.findByText("Couldn't load your trial alerts.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })
})
