// @vitest-environment jsdom
/**
 * The upgrade sheet, through the gate that mounts it: what it says, and what it
 * offers to whom. The person who can't buy a plan must never be sent to buy one.
 *
 * Plain DOM assertions — jest-dom is not set up in this project.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => nav }))
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => null }))
vi.mock("../../services/plans.api", () => ({ getEntitlementsApi: vi.fn() }))

import { useAuthStore } from "@/store/auth.store"
import { planKeys } from "../../hooks/usePlans"
import { getEntitlementsApi } from "../../services/plans.api"
import { openUpgradeForFeature, useUpgradeSheetStore } from "../../store/upgradeSheet.store"
import { CLUB_PRO_UPGRADE, entitlements, planError } from "../../testing"
import type { EntitlementFeature, PlanErrorPayload } from "../../types"
import { upgradeTitle } from "./UpgradeSheet"
import UpgradeSheetGate from "./UpgradeSheetGate"

const getEntitlements = vi.mocked(getEntitlementsApi)

let client: QueryClient

function mount() {
  return render(
    <QueryClientProvider client={client}>
      <button type="button">Create squad</button>
      <UpgradeSheetGate />
    </QueryClientProvider>
  )
}

const open = (overrides: Partial<PlanErrorPayload> = {}) =>
  act(() => useUpgradeSheetStore.getState().open(planError(overrides)))

/** The dashboard's locked range: a limit with nothing counted. */
const ANALYTICS: EntitlementFeature = {
  key: "org.analytics_days",
  name: "Analytics history",
  kind: "limit",
  unit: "days",
  available: true,
  enforced: true,
  enabled: true,
  limit: 7,
  used: null,
  message: "Your plan shows the last 7 days.",
  upgrade: { ...CLUB_PRO_UPGRADE, value: 90, value_label: "90" },
}

const analyticsRefusal = (overrides: Partial<PlanErrorPayload> = {}) => ({
  feature: "org.analytics_days",
  feature_name: "Analytics history",
  message: "Your plan shows the last 7 days.",
  limit: 7,
  used: null,
  upgrade: { ...CLUB_PRO_UPGRADE, value: 90, value_label: "90" },
  ...overrides,
})

const dialog = () => screen.getByRole("dialog")
const inSheet = () => within(dialog())

function actAs(permissions: string[] | null) {
  useAuthStore.setState(
    (permissions === null
      ? { actorType: "user", actorId: null, currentOrganization: null }
      : {
          actorType: "organization",
          actorId: "org-1",
          currentOrganization: { id: "org-1", name: "Dream FC", my_permissions: permissions },
        }) as never
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  getEntitlements.mockResolvedValue(entitlements())
  useUpgradeSheetStore.setState({ payload: null, source: "server", openedAt: 0, sentence: "" })
  useAuthStore.setState({ isAuthenticated: true, user: { id: "user-1" } } as never)
  actAs(["billing.manage"])
})

afterEach(() => {
  cleanup()
  window.history.replaceState(null, "", "/")
})

describe("what it says", () => {
  it("renders nothing until there is a refusal, and asks for nothing", () => {
    mount()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(getEntitlements).not.toHaveBeenCalled()
  })

  it("names the numbers for a limit", async () => {
    mount()
    open({
      feature: "org.active_trials",
      feature_name: "Active trials",
      message: "Your plan includes 2 trials at a time. Close one to open another.",
    })

    expect(dialog().getAttribute("aria-modal")).toBe("true")
    expect(screen.getByRole("dialog", { name: "2 of 2 active trials used" })).toBeTruthy()
    expect(
      inSheet().getByText("Your plan includes 2 trials at a time. Close one to open another.")
    ).toBeTruthy()
    // The unit comes from the entitlements once they are there.
    expect(await inSheet().findByText("2 trials")).toBeTruthy()
  })

  it("puts the two plans side by side", async () => {
    mount()
    open()
    expect(inSheet().getByText("Free")).toBeTruthy()
    expect(await inSheet().findByText("2 squads")).toBeTruthy()
    expect(inSheet().getByText("Club Pro")).toBeTruthy()
    // The same words on both tiles, not "2 squads" beside a bare "50".
    expect(inSheet().getByText("50 squads")).toBeTruthy()
  })

  it("says No limit for a plan without one", async () => {
    mount()
    open({
      feature: "org.active_trials",
      feature_name: "Active trials",
      upgrade: { ...CLUB_PRO_UPGRADE, value: null, value_label: "No limit" },
    })
    expect(await inSheet().findByText("2 trials")).toBeTruthy()
    expect(inSheet().getByText("No limit")).toBeTruthy()
  })

  it("offers the next plan's number when nothing was counted", async () => {
    getEntitlements.mockResolvedValue(
      entitlements({ features: [...entitlements().features, ANALYTICS] })
    )
    mount()
    open(analyticsRefusal())

    expect(
      await screen.findByRole("dialog", { name: "Get 90 days with Club Pro" })
    ).toBeTruthy()
    expect(inSheet().getByText("7 days")).toBeTruthy()
    expect(inSheet().getByText("90 days")).toBeTruthy()
    expect(screen.queryByRole("dialog", { name: /is part of/ })).toBeNull()
  })

  it("says No limit with the plan when the next one has none", async () => {
    getEntitlements.mockResolvedValue(
      entitlements({ features: [...entitlements().features, ANALYTICS] })
    )
    mount()
    open(
      analyticsRefusal({
        upgrade: { ...CLUB_PRO_UPGRADE, value: null, value_label: "No limit" },
      })
    )
    expect(screen.getByRole("dialog", { name: "No limit with Club Pro" })).toBeTruthy()
    expect(await inSheet().findByText("7 days")).toBeTruthy()
  })

  it("counts one as one", async () => {
    mount()
    open({ feature: "org.branches", feature_name: "Branches", limit: 1, used: 1 })
    expect(await inSheet().findByText("1 branch")).toBeTruthy()
  })

  it("says the number alone while the unit isn't known", () => {
    getEntitlements.mockReturnValue(new Promise(() => undefined))
    mount()
    open()
    expect(inSheet().getByText("2")).toBeTruthy()
    expect(inSheet().getByText("50")).toBeTruthy()
  })

  it("names the plan for a switch, and what they have now", () => {
    mount()
    open({
      code: "plan_required",
      feature: "org.applicant_export",
      feature_name: "Applicant download",
      message: "Downloading the applicant list isn't included in your plan.",
      limit: null,
      used: null,
      upgrade: { ...planError().upgrade!, value: true, value_label: "Included" },
    })
    expect(
      screen.getByRole("dialog", { name: "Applicant download is part of Club Pro" })
    ).toBeTruthy()
    expect(inSheet().getByText("Not included")).toBeTruthy()
    expect(inSheet().getByText("Included")).toBeTruthy()
  })
})

describe("upgradeTitle", () => {
  it("names the numbers when the use is known", () => {
    expect(upgradeTitle(planError(), "squads")).toBe("2 of 2 squads used")
  })

  it("names the next plan's number when nothing was counted", () => {
    expect(upgradeTitle(planError(analyticsRefusal()), "days")).toBe(
      "Get 90 days with Club Pro"
    )
    expect(upgradeTitle(planError(analyticsRefusal()))).toBe("Get 90 with Club Pro")
    expect(
      upgradeTitle(
        planError(
          analyticsRefusal({
            upgrade: { ...CLUB_PRO_UPGRADE, value: null, value_label: "No limit" },
          })
        ),
        "days"
      )
    ).toBe("No limit with Club Pro")
    expect(
      upgradeTitle(
        planError(
          analyticsRefusal({
            upgrade: { ...CLUB_PRO_UPGRADE, value: 1, value_label: "1" },
          })
        ),
        "days"
      )
    ).toBe("Get 1 day with Club Pro")
  })

  it("names the feature when there is no next plan to offer", () => {
    expect(upgradeTitle(planError(analyticsRefusal({ upgrade: null })), "days")).toBe(
      "Analytics history is part of Pro"
    )
  })

  it("names the feature for a switch", () => {
    expect(
      upgradeTitle(
        planError({
          code: "plan_required",
          feature: "org.applicant_export",
          feature_name: "Applicant download",
          limit: null,
          used: null,
          upgrade: { ...CLUB_PRO_UPGRADE, value: true, value_label: "Included" },
        })
      )
    ).toBe("Applicant download is part of Club Pro")
  })
})

describe("what it offers", () => {
  it("an owner: the plan's page and its price", () => {
    mount()
    open()
    const link = inSheet().getByRole("link", { name: "See Club Pro" })
    expect(link.getAttribute("href")).toBe("/pricing?for=club")
    expect(inSheet().getByText("From ₹999/month")).toBeTruthy()
    expect(inSheet().getByRole("button", { name: "Not now" })).toBeTruthy()
  })

  it("a person: their own plans", () => {
    actAs(null)
    mount()
    open({
      audience: "person",
      feature: "person.highlights",
      feature_name: "Highlight videos",
      plan: { key: "player_free", name: "Free" },
      upgrade: {
        plan_key: "player_pro",
        plan_name: "Player Pro",
        value: 30,
        value_label: "30",
        price_from: { amount: 9900, currency: "INR", interval: "month" },
      },
    })
    expect(
      inSheet().getByRole("link", { name: "See Player Pro" }).getAttribute("href")
    ).toBe("/pricing?for=player")
    expect(inSheet().getByText("From ₹99/month")).toBeTruthy()
  })

  it("no price line when the plan has none", () => {
    mount()
    open({ upgrade: { ...planError().upgrade!, price_from: null } })
    expect(inSheet().getByRole("link", { name: "See Club Pro" })).toBeTruthy()
    expect(inSheet().queryByText(/From ₹/)).toBeNull()
  })

  it("a coach: who to ask, and no way to buy", () => {
    actAs(["members.view", "squads.view"])
    mount()
    open()
    expect(
      inSheet().getByText("Only an owner can change the plan. Ask an owner of Dream FC.")
    ).toBeTruthy()
    expect(inSheet().queryByRole("link")).toBeNull()
    expect(inSheet().getByRole("button", { name: "Not now" })).toBeTruthy()
  })

  it("before the plans are shown: that they are coming", () => {
    mount()
    open({ pricing_visible: false })
    expect(inSheet().getByText("Pro plans are coming soon.")).toBeTruthy()
    expect(inSheet().queryByRole("link")).toBeNull()
    expect(inSheet().queryByText(/From ₹/)).toBeNull()
  })

  it("on the top plan: the sentence and a single OK", () => {
    mount()
    open({ upgrade: null, limit: 10, used: 10, plan: { key: "club_pro", name: "Club Pro" } })
    expect(inSheet().getByText("Your plan includes 2 squads.")).toBeTruthy()
    expect(inSheet().queryByText("Not now")).toBeNull()
    expect(inSheet().queryByRole("link")).toBeNull()

    fireEvent.click(inSheet().getByRole("button", { name: "OK" }))
    return waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })
})

describe("opening and closing", () => {
  it("leaves for the plans through the overlay, so back doesn't meet a dead entry", async () => {
    mount()
    open()
    fireEvent.click(inSheet().getByRole("link", { name: "See Club Pro" }))
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/pricing?for=club"))
    // Closed by then; it leaves the DOM once its exit has played.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it.each([
    ["Not now", () => fireEvent.click(inSheet().getByRole("button", { name: "Not now" }))],
    ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
    ["the backdrop", () => fireEvent.click(dialog().parentElement!)],
    ["the phone's back", () => window.history.back()],
  ])("closes with %s and gives focus back", async (_name, close) => {
    mount()
    const opener = screen.getByRole("button", { name: "Create squad" })
    opener.focus()
    open()
    await waitFor(() => expect(dialog().contains(document.activeElement)).toBe(true))

    act(() => void close())

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(useUpgradeSheetStore.getState().payload).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it("stays when the sheet itself is tapped", () => {
    mount()
    open()
    fireEvent.click(dialog())
    expect(dialog()).toBeTruthy()
  })

  it("keeps Escape from whatever it opened over", () => {
    const underneath = vi.fn()
    document.addEventListener("keydown", underneath)
    mount()
    open()
    fireEvent.keyDown(document.body, { key: "Escape" })
    expect(underneath).not.toHaveBeenCalled()
    document.removeEventListener("keydown", underneath)
  })

  it("refreshes the plan's counts after a server refusal, and only then", () => {
    const invalidate = vi.spyOn(client, "invalidateQueries")
    mount()
    open()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: planKeys.all })

    invalidate.mockClear()
    const plan = entitlements()
    act(() => openUpgradeForFeature(plan.features[0], plan))
    expect(invalidate).not.toHaveBeenCalled()
  })

  it("goes away with the shell it was mounted in", () => {
    const { unmount } = mount()
    open()
    unmount()
    expect(useUpgradeSheetStore.getState().payload).toBeNull()
  })
})

describe("openUpgradeForFeature", () => {
  it("builds the same payload from an entitlements feature", () => {
    const plan = entitlements()
    act(() => openUpgradeForFeature(plan.features[0], plan))

    expect(useUpgradeSheetStore.getState()).toMatchObject({
      source: "client",
      payload: {
        code: "plan_limit",
        message: "Your plan includes 2 trials at a time. Close one to open another.",
        feature: "org.active_trials",
        feature_name: "Active trials",
        audience: "organization",
        limit: 2,
        used: 2,
        plan: { key: "club_free", name: "Free" },
        pricing_visible: true,
      },
    })
  })

  it("is plan_required for a switch, with no numbers", () => {
    const plan = entitlements()
    act(() =>
      openUpgradeForFeature(
        {
          key: "org.bulk_messages",
          name: "Message many applicants at once",
          kind: "switch",
          limit: null,
          used: null,
          message: "x",
          upgrade: null,
        },
        plan
      )
    )
    expect(useUpgradeSheetStore.getState().payload).toMatchObject({
      code: "plan_required",
      limit: null,
      used: null,
    })
  })
})
