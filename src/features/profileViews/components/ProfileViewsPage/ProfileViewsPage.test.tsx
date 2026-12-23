// @vitest-environment jsdom
/**
 * /profile-views: the range chips in ?days=, the locked teaser and its Go Pro,
 * named and private rows, Load more, the org-actor state and the empty window,
 * and the chart only once the views fall on 3 different days.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { entitlements } from "@/features/plans/testing"
import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"
import type { ProfileViewItem, ProfileViewsFirstPage } from "../../types"
import ProfileViewsPage, { parseWindow, shortAgo } from "./ProfileViewsPage"

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  replace: vi.fn(),
  search: "",
  entitlements: undefined as unknown,
}))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, patch: mocks.patch } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: mocks.replace }),
  usePathname: () => "/profile-views",
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui", () => ({ BackHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({
  default: ({ src }: { src?: string }) => <span data-avatar={src ?? ""} />,
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: vi.fn() }) }))
vi.mock("../DailyViewsChart/DailyViewsChart", () => ({
  default: ({ points }: { points: unknown[] }) => <div data-testid="trend">{points.length}</div>,
}))
vi.mock("@/features/profile/components/ProfileShareMenu/ProfileShareMenu", () => ({
  default: () => <button type="button">Share profile</button>,
}))
vi.mock("@/features/profile/hooks/useProfileQueries", () => ({
  useMyProfile: () => ({ data: { id: "user-1", username: "me", name: "Me", profile_photo: "" } }),
}))
vi.mock("@/features/plans/hooks/usePlans", () => ({
  useEntitlements: () => ({ data: mocks.entitlements }),
  featureOf: () => undefined,
}))

const named: ProfileViewItem = {
  id: "row-1",
  kind: "club",
  is_private: false,
  name: "Kochi FC",
  username: "kochifc",
  avatar: "https://media.example.com/kochi.webp",
  subtitle: "Club",
  target_type: "organization",
  label: "Kochi FC",
  place: "Kerala",
  views: 3,
  last_viewed_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
}

const person: ProfileViewItem = {
  ...named,
  id: "row-2",
  kind: "coach",
  name: "Cora Coach",
  username: "cora",
  subtitle: "Football",
  target_type: "user",
  label: "Cora Coach",
  views: 1,
}

const hidden: ProfileViewItem = {
  id: "row-3",
  kind: "coach",
  is_private: true,
  name: null,
  username: null,
  avatar: null,
  subtitle: null,
  target_type: null,
  label: "A coach from Kerala",
  place: "Kerala",
  views: 1,
  last_viewed_at: new Date().toISOString(),
}

const firstPage = (overrides: Partial<ProfileViewsFirstPage> = {}): ProfileViewsFirstPage => ({
  days: 90,
  total: 6,
  unique_viewers: 3,
  by_kind: { clubs: 3, coaches: 2, scouts: 1, players: 0, others: 0 },
  top_places: [{ place: "Kerala", count: 5 }, { place: "Goa", count: 1 }],
  // Views on 3 different days: enough for a chart (see viewsChart.ts).
  trend: [
    { date: "2026-11-25", count: 1 },
    { date: "2026-11-26", count: 2 },
    { date: "2026-11-27", count: 3 },
  ],
  locked: false,
  results: [named, hidden],
  next_cursor: null,
  ...overrides,
})

const answer = (data: unknown) => ({ data: { data } })

const route = (pages: { first: ProfileViewsFirstPage; more?: unknown }) => {
  mocks.get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
    if (url === "/profile-views/settings") return answer({ private_browsing: false })
    if (url === "/profile-views") {
      return config?.params?.cursor ? answer(pages.more) : answer(pages.first)
    }
    throw new Error(`unexpected ${url}`)
  })
}

const renderPage = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
    >
      <ProfileViewsPage />
    </QueryClientProvider>
  )

beforeEach(() => {
  mocks.get.mockReset()
  mocks.patch.mockReset()
  mocks.replace.mockReset()
  mocks.search = ""
  mocks.entitlements = entitlements({
    account: { type: "person", id: "user-1" },
    plan: { key: "player_free", name: "Free", tier: "free", is_default: true },
    features: [
      {
        key: "person.profile_viewers",
        name: "Who viewed your profile",
        kind: "switch",
        unit: "",
        available: true,
        enforced: true,
        enabled: false,
        limit: null,
        used: null,
        message: "See who viewed your profile with Player Pro.",
        upgrade: null,
      },
    ],
  })
  useUpgradeSheetStore.setState({ payload: null })
  useAuthStore.setState({ user: { id: "user-1", role: "player" } as never, actorType: "user", actorId: null })
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    }
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("ProfileViewsPage", () => {
  it("defaults to 90 days and the chips move ?days=", async () => {
    route({ first: firstPage() })
    renderPage()

    await screen.findByText("Kochi FC")
    expect(mocks.get).toHaveBeenCalledWith("/profile-views", {
      actor: { type: "user" },
      params: { days: 90 },
    })
    expect(screen.getByRole("button", { name: "90 days" }).getAttribute("aria-pressed")).toBe("true")

    fireEvent.click(screen.getByRole("button", { name: "30 days" }))
    expect(mocks.replace).toHaveBeenCalledWith("/profile-views?days=30", { scroll: false })
  })

  it("reads the window from ?days=", async () => {
    mocks.search = "days=7"
    route({ first: firstPage({ days: 7 }) })
    renderPage()

    await screen.findByText("Kochi FC")
    expect(mocks.get).toHaveBeenCalledWith("/profile-views", {
      actor: { type: "user" },
      params: { days: 7 },
    })
  })

  it("shows the summary: total, unique viewers, the tiles, the trend and top places", async () => {
    route({ first: firstPage() })
    renderPage()

    await screen.findByText("Kochi FC")
    expect(screen.getByText("6")).toBeTruthy()
    expect(screen.getByText("3 people and clubs")).toBeTruthy()
    expect(screen.getByText("Clubs")).toBeTruthy()
    expect(screen.getByText("Coaches")).toBeTruthy()
    expect(screen.getByText("Scouts")).toBeTruthy()
    expect(screen.getByText("Players")).toBeTruthy()
    expect(screen.queryByText("Others")).toBeNull()
    expect(screen.getByTestId("trend").textContent).toBe("3")
    expect(screen.getByText("Goa")).toBeTruthy()
  })

  it("views on only 2 days: no chart, the rest of the summary stays", async () => {
    route({
      first: firstPage({
        trend: [
          { date: "2026-11-25", count: 0 },
          { date: "2026-11-26", count: 2 },
          { date: "2026-11-27", count: 4 },
        ],
      }),
    })
    renderPage()

    await screen.findByText("Kochi FC")
    expect(screen.getByText("6")).toBeTruthy()
    expect(screen.getByText("Goa")).toBeTruthy()
    expect(screen.queryByTestId("trend")).toBeNull()
  })

  it("locked: the numbers, three blurred rows and Go Pro opening the upgrade sheet", async () => {
    route({ first: firstPage({ locked: true, results: [] }) })
    const { container } = renderPage()

    expect(await screen.findByText("See who viewed your profile")).toBeTruthy()
    expect(screen.getByText("Clubs, coaches and scouts who looked you up, with Pro.")).toBeTruthy()
    expect(screen.getByText("6")).toBeTruthy()
    expect(container.querySelectorAll("[aria-hidden='true'] li").length).toBe(3)
    expect(screen.queryByText("Kochi FC")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Go Pro" }))
    const payload = useUpgradeSheetStore.getState().payload
    expect(payload?.feature).toBe("person.profile_viewers")
    expect(payload?.message).toBe("See who viewed your profile with Player Pro.")
  })

  it("unlocked: a named row links to the profile; a private one has no link and no name", async () => {
    route({ first: firstPage({ results: [named, person, hidden] }) })
    renderPage()

    const club = (await screen.findByText("Kochi FC")).closest("a")
    expect(club?.getAttribute("href")).toBe("/organization/profile/kochifc")
    expect(screen.getByText("Club · Kerala")).toBeTruthy()
    expect(screen.getByText("2d ago · 3 views")).toBeTruthy()
    expect(screen.getByText("Cora Coach").closest("a")?.getAttribute("href")).toBe("/profile/cora")

    const privateRow = screen.getByText("A coach from Kerala").closest("li") as HTMLElement
    expect(privateRow.querySelector("a")).toBeNull()
    expect(privateRow.textContent).toContain("Private")
    expect(privateRow.textContent).not.toContain("Cora")
    expect(privateRow.querySelector("[data-avatar]")).toBeNull()
  })

  it("Load more fetches the next page by its cursor", async () => {
    route({
      first: firstPage({ results: [named], next_cursor: "cursor-2" }),
      more: { results: [person], next_cursor: null },
    })
    renderPage()

    await screen.findByText("Kochi FC")
    fireEvent.click(screen.getByRole("button", { name: "Load more" }))

    expect(await screen.findByText("Cora Coach")).toBeTruthy()
    expect(mocks.get).toHaveBeenCalledWith("/profile-views", {
      actor: { type: "user" },
      params: { days: 90, cursor: "cursor-2" },
    })
    await waitFor(() => expect(screen.queryByRole("button", { name: "Load more" })).toBeNull())
  })

  it("an empty window says so", async () => {
    route({ first: firstPage({ total: 0, unique_viewers: 0, results: [], top_places: [] }) })
    renderPage()

    expect(
      await screen.findByText("No views in the last 90 days. Share your profile to get seen.")
    ).toBeTruthy()
    expect(screen.getByRole("button", { name: "Share profile" })).toBeTruthy()
  })

  it("acting as an org: a calm state and no requests", () => {
    useAuthStore.setState({ actorType: "organization", actorId: "org-1" })
    renderPage()

    expect(
      screen.getByText(
        "Profile views are for your personal profile. Switch to your account to see them."
      )
    ).toBeTruthy()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it("a failed load is a calm retry", async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === "/profile-views/settings") return answer({ private_browsing: false })
      throw new Error("500")
    })
    renderPage()

    expect(await screen.findByText("Couldn't load your profile views.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })
})

describe("helpers", () => {
  it("parseWindow takes 7, 30 or 90 and defaults to 90", () => {
    expect(parseWindow("7")).toBe(7)
    expect(parseWindow("30")).toBe(30)
    expect(parseWindow("14")).toBe(90)
    expect(parseWindow(null)).toBe(90)
  })

  it("shortAgo is short", () => {
    const now = Date.parse("2026-11-27T12:00:00Z")
    expect(shortAgo("2026-11-27T11:59:40Z", now)).toBe("now")
    expect(shortAgo("2026-11-27T11:30:00Z", now)).toBe("30m ago")
    expect(shortAgo("2026-11-27T07:00:00Z", now)).toBe("5h ago")
    expect(shortAgo("2026-11-25T12:00:00Z", now)).toBe("2d ago")
  })
})
