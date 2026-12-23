// @vitest-environment jsdom
/**
 * Which surfaces draw the compact row and which keep the poster. The LISTS a
 * player scans (All recruitments, Recommended, Saved, an org's trials) are
 * rows, and so are their loading placeholders; the RAILS that scroll sideways
 * (the discovery rails, Promoted trials: see PromotedCard.test) keep the 4:5
 * poster. The card itself is stubbed: its two layouts have their own tests.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { Recruitment } from "../../services/recruitments.api"
import RecommendedRecruitments from "../RecommendedRecruitments/RecommendedRecruitments"
import RecruitmentDiscovery from "../RecruitmentDiscovery/RecruitmentDiscovery"
import RecruitmentRail from "../RecruitmentDiscovery/RecruitmentRail"
import RecruitmentsList from "../RecruitmentsList/RecruitmentsList"
import SavedRecruitmentsList from "../SavedRecruitmentsList/SavedRecruitmentsList"

const state = vi.hoisted(() => ({
  list: { data: undefined as unknown, isLoading: false },
  saved: { data: undefined as unknown, isLoading: false },
  discover: undefined as unknown,
}))

vi.mock("./RecruitmentCard", () => ({
  default: ({ recruitment, layout }: { recruitment: { id: string }; layout?: string }) => (
    <div data-card={layout ?? "poster"} data-id={recruitment.id} />
  ),
}))
vi.mock("./RecruitmentCardSkeleton", () => ({
  default: ({ layout }: { layout?: string } = {}) => <div data-skeleton={layout ?? "poster"} />,
}))

const page = (results: unknown[]) => ({
  pages: [{ results, count: results.length, next: null, previous: null }],
  pageParams: [1],
})

vi.mock("../../hooks/useRecruitments", () => ({
  useRecruitmentsList: () => ({
    data: state.list.data,
    isLoading: state.list.isLoading,
    isError: false,
    refetch: vi.fn(),
    isFetchingNextPage: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
  }),
  useRecruitmentDiscover: () => ({ data: state.discover }),
  useToggleSaveRecruitment: () => ({ mutate: vi.fn() }),
}))
vi.mock("../../hooks/useSavedRecruitments", () => ({
  useSavedRecruitments: () => ({
    data: state.saved.data,
    isLoading: state.saved.isLoading,
    isError: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
  }),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/recruitments",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/features/profile/hooks/useSportsQueries", () => ({ useSportsList: () => ({ data: [] }) }))
vi.mock("@/features/profile/context/PublicProfileContext", () => ({ usePublicSection: () => undefined }))
vi.mock("@/shared/services/navigation.service", () => ({
  useNavigation: () => ({ toRecruitmentsList: () => "/org/trials" }),
}))
vi.mock("../RecruitmentDiscovery/RecruitmentFilters", () => ({ default: () => null }))
vi.mock("../CreateRecruitmentModal/CreateRecruitmentTrigger", () => ({ default: () => null }))
vi.mock("@/features/boosts/components/PromotedTrialsRail/PromotedTrialsRail", () => ({ default: () => null }))

const trial = (id: string) =>
  ({
    id,
    title: `Trial ${id}`,
    status: "active",
    recruitment_type: "open_trial",
    application_deadline: "2999-01-01T00:00:00Z",
    event_date: "2999-01-09T00:00:00Z",
    timezone: "Asia/Kolkata",
    organization: { id: "org-1", name: "Dream FC", username: "dreamfc", logo: "" },
  }) as unknown as Recruitment

const layouts = (selector: "data-card" | "data-skeleton") =>
  Array.from(document.querySelectorAll(`[${selector}]`)).map((el) => el.getAttribute(selector))

beforeAll(() => {
  // The lists page on an IntersectionObserver, which jsdom does not have.
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  } as unknown as typeof IntersectionObserver
})

beforeEach(() => {
  state.list = { data: page([trial("a"), trial("b")]), isLoading: false }
  state.saved = { data: page([trial("s")]), isLoading: false }
  state.discover = undefined
})

afterEach(cleanup)

const LISTS = [
  ["Recommended", () => <RecommendedRecruitments />, "list"],
  ["Saved", () => <SavedRecruitmentsList />, "saved"],
  ["an org's trials", () => <RecruitmentsList username="dreamfc" />, "list"],
  ["All recruitments", () => <RecruitmentDiscovery />, "list"],
] as const

describe.each(LISTS)("%s", (_name, view, source) => {
  it("draws every trial as the compact row", () => {
    render(view())
    const drawn = layouts("data-card")
    expect(drawn.length).toBeGreaterThan(0)
    expect(new Set(drawn)).toEqual(new Set(["row"]))
  })

  it("loads with row placeholders, the same shape it settles into", () => {
    state[source] = { data: undefined, isLoading: true }
    render(view())
    const drawn = layouts("data-skeleton")
    expect(drawn.length).toBeGreaterThan(0)
    expect(new Set(drawn)).toEqual(new Set(["row"]))
  })
})

describe("the discovery rails", () => {
  it("keep the poster above the rows of All recruitments", () => {
    state.discover = {
      recommended: [trial("r1"), trial("r2")],
      closing_soon: [trial("c1")],
      near_you: [],
      new_this_week: [],
      promoted: [],
      missing_profile_fields: [],
      max_distance_km: 50,
    }
    render(<RecruitmentDiscovery />)

    const byId = (id: string) => document.querySelector(`[data-id='${id}']`)!.getAttribute("data-card")
    expect(byId("r1")).toBe("poster")
    expect(byId("r2")).toBe("poster")
    expect(byId("c1")).toBe("poster")
    // The list under them is still rows.
    expect(byId("a")).toBe("row")
    expect(screen.getByText("All recruitments")).toBeTruthy()
  })

  it("a rail on its own is posters", () => {
    render(<RecruitmentRail title="Near you" icon="mdi:map-marker" items={[trial("n1")]} seeAllHref="/x" />)
    expect(layouts("data-card")).toEqual(["poster"])
  })
})
