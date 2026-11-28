// @vitest-environment jsdom
/**
 * The analytics range lock: a range the plan doesn't include opens the upgrade
 * sheet and changes nothing, and the selected range is the server's.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: () => null }))
vi.mock("@/shared/services/navigation.service", () => ({
  useNavigation: () => ({ toRecruitment: () => "/", toProfile: () => "/" }),
}))
vi.mock("@/features/orgPage/components/DashboardStrip/DashboardStrip", () => ({
  default: () => null,
}))
vi.mock("@/features/posts/components/CreatePostModal/CreatePostModal", () => ({
  default: () => null,
}))
vi.mock(
  "@/features/recruitments/components/CreateRecruitmentModal/CreateRecruitmentTrigger",
  () => ({ default: () => null })
)
vi.mock("../TrendChart/TrendChart", () => ({ default: () => null }))
vi.mock("../../services/dashboard.api", () => ({ getDashboardApi: vi.fn() }))
vi.mock("@/features/plans/services/plans.api", () => ({ getEntitlementsApi: vi.fn() }))

import { getEntitlementsApi } from "@/features/plans/services/plans.api"
import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { CLUB_PRO_UPGRADE, entitlements } from "@/features/plans/testing"
import { useAuthStore } from "@/store/auth.store"
import { getDashboardApi, type DashboardData, type DashboardRange } from "../../services/dashboard.api"
import DashboardView from "./DashboardView"

const getDashboard = vi.mocked(getDashboardApi)
const getEntitlements = vi.mocked(getEntitlementsApi)

const UPGRADE = { ...CLUB_PRO_UPGRADE, value: 90, value_label: "90" }

function dashboard(range: number, range_limit?: DashboardData["range_limit"]): DashboardData {
  return {
    range,
    range_limit,
    stats: {
      active_recruitments: 0,
      total_applications: 0,
      new_applications_in_range: 0,
      followers_count: 0,
      new_followers_in_range: 0,
      total_recruitment_views: 0,
    },
    pipeline: {},
    needs_attention: {
      unreviewed_applications: 0,
      deadlines_soon: [],
      drafts: [],
      near_capacity: [],
    },
    recruitments_table: [],
    trends: { applications_per_day: [], followers_per_day: [] },
    upcoming_events: [],
    top_posts: [],
  }
}

/** The server on Free: whatever is asked, seven days. */
const onFree = () =>
  getDashboard.mockResolvedValue(dashboard(7, { max_days: 7, upgrade: UPGRADE }))

/** And on Pro: what was asked. */
const onPro = () =>
  getDashboard.mockImplementation(async (range: DashboardRange) =>
    dashboard(range, { max_days: 90, upgrade: null })
  )

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DashboardView organization={{ id: "org-1", name: "Dream FC", username: "dreamfc" } as never} />
    </QueryClientProvider>
  )
}

const chip = (name: string | RegExp) => screen.findByRole("tab", { name })
const selected = () =>
  screen
    .getAllByRole("tab")
    .filter((tab) => tab.getAttribute("aria-selected") === "true")
    .map((tab) => tab.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  getEntitlements.mockResolvedValue(entitlements())
  useUpgradeSheetStore.setState({ payload: null, openedAt: 0, sentence: "" })
  useAuthStore.setState({
    isAuthenticated: true,
    actorType: "organization",
    actorId: "org-1",
    user: { id: "user-1" },
  } as never)
})

afterEach(cleanup)

describe("on a plan with seven days", () => {
  // Braces on purpose: a function a hook returns is run as its teardown, and the
  // mock's setters return the mock.
  beforeEach(() => {
    onFree()
  })

  it("locks the longer ranges and keeps their label", async () => {
    mount()
    expect((await chip("30 days, Pro")).textContent).toContain("30d")
    expect((await chip("90 days, Pro")).textContent).toContain("Pro")
    expect((await chip("7d")).textContent).toBe("7d")
  })

  it("shows the range the server used, not the one it was asked for", async () => {
    mount()
    await chip("90 days, Pro")
    expect(getDashboard).toHaveBeenCalledWith(30)
    expect(selected()).toEqual(["7d"])
  })

  it("opens the sheet on a locked one and changes nothing", async () => {
    mount()
    fireEvent.click(await chip("90 days, Pro"))
    await waitFor(() => expect(getEntitlements).toHaveBeenCalled())

    expect(useUpgradeSheetStore.getState()).toMatchObject({
      source: "client",
      payload: {
        code: "plan_limit",
        feature: "org.analytics_days",
        feature_name: "Analytics history",
        message: "Your plan shows the last 7 days.",
        audience: "organization",
        limit: 7,
        used: null,
        plan: { name: "Free" },
        upgrade: UPGRADE,
      },
    })
    expect(getDashboard).toHaveBeenCalledTimes(1)
    expect(selected()).toEqual(["7d"])
  })

  it("takes the plan and the switches from the entitlements once they are there", async () => {
    getEntitlements.mockResolvedValue(
      entitlements({ plan: { key: "club_lite", name: "Club Lite", tier: "pro", is_default: false } })
    )
    mount()
    const locked = await chip("90 days, Pro")
    await waitFor(() => {
      fireEvent.click(locked)
      expect(useUpgradeSheetStore.getState().payload?.plan.name).toBe("Club Lite")
    })
    expect(useUpgradeSheetStore.getState().payload?.pricing_visible).toBe(true)
  })

  it("stays locked while an allowed range loads", async () => {
    mount()
    await chip("90 days, Pro")
    getDashboard.mockReturnValue(new Promise(() => undefined))
    fireEvent.click(await chip("7d"))
    expect(await chip("90 days, Pro")).toBeTruthy()
  })
})

describe("on a plan with all of it", () => {
  it("locks nothing, and a range is just a range", async () => {
    onPro()
    mount()
    fireEvent.click(await chip("90d"))

    await waitFor(() => expect(getDashboard).toHaveBeenCalledWith(90))
    await waitFor(() => expect(selected()).toEqual(["90d"]))
    expect(screen.queryByRole("tab", { name: /Pro/ })).toBeNull()
    expect(useUpgradeSheetStore.getState().payload).toBeNull()
  })

  it("locks nothing for a server that says nothing about it", async () => {
    getDashboard.mockImplementation(async (range: DashboardRange) => dashboard(range))
    mount()
    expect(await chip("90d")).toBeTruthy()
    await waitFor(() => expect(selected()).toEqual(["30d"]))
  })
})
