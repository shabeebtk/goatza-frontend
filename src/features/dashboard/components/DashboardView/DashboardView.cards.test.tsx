// @vitest-environment jsdom
/**
 * The org dashboard's top half on a phone. What this pins: four stat cards,
 * each one head line (icon, then label) over the number, with "+3 this
 * period" or "No change" (the " this period" tail is its own span, which the
 * phone layout drops); the grid stays two across at every phone width (no
 * one-column rule, which made the four numbers a screen of scrolling); the
 * Follower growth chart is neutral ink, never the Shortlisted violet, and
 * Applications keeps the brand green; the pipeline's stage colours are
 * unchanged, in pipeline order.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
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
vi.mock("../TrendChart/TrendChart", () => ({
  default: ({ title, accent }: { title: string; accent: string }) => (
    <div data-chart={title} data-accent={accent} />
  ),
}))
vi.mock("../../services/dashboard.api", () => ({ getDashboardApi: vi.fn() }))
vi.mock("@/features/plans/services/plans.api", () => ({ getEntitlementsApi: vi.fn() }))

import { getEntitlementsApi } from "@/features/plans/services/plans.api"
import { entitlements } from "@/features/plans/testing"
import { useAuthStore } from "@/store/auth.store"
import { getDashboardApi, type DashboardData } from "../../services/dashboard.api"
import DashboardView from "./DashboardView"

const getDashboard = vi.mocked(getDashboardApi)

const DATA: DashboardData = {
  range: 7,
  range_limit: { max_days: 90, upgrade: null },
  stats: {
    active_recruitments: 2,
    total_applications: 21,
    new_applications_in_range: 3,
    followers_count: 1250,
    new_followers_in_range: 0,
    total_recruitment_views: 480,
  },
  pipeline: { applied: 10, reviewing: 5, shortlisted: 3, trial_confirmed: 2, selected: 1 },
  needs_attention: { unreviewed_applications: 0, deadlines_soon: [], drafts: [], near_capacity: [] },
  recruitments_table: [
    {
      id: "rec-1",
      title: "U17 trials",
      recruitment_type: "trial",
      status: "active",
      views_count: 480,
      applications_count: 21,
      confirmed_count: 2,
      selected_count: 1,
      conversion: 4.4,
      application_deadline: null,
      event_date: null,
    },
  ],
  trends: { applications_per_day: [], followers_per_day: [] },
  upcoming_events: [],
  top_posts: [],
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DashboardView organization={{ id: "org-1", name: "Dream FC", username: "dreamfc" } as never} />
    </QueryClientProvider>
  )
}

/** A stat card by its label. */
const statCard = (label: string) =>
  screen.getByText(label, { selector: "[class*='statLabel']" }).closest<HTMLElement>("[class*='statCard']")!

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getEntitlementsApi).mockResolvedValue(entitlements())
  getDashboard.mockResolvedValue(DATA)
  useAuthStore.setState({
    isAuthenticated: true,
    actorType: "organization",
    actorId: "org-1",
    user: { id: "user-1" },
  } as never)
})

afterEach(cleanup)

describe("stat cards", () => {
  it("four cards: the icon then the label on one head line, then the number", async () => {
    mount()
    await screen.findByText("Application pipeline")

    const labels = ["Active recruitments", "Applications", "Followers", "Recruitment views"]
    const values = ["2", "21", "1,250", "480"]
    labels.forEach((label, i) => {
      const card = statCard(label)
      const head = card.querySelector<HTMLElement>("[class*='statHead']")!
      // Icon first, label second: the order the compact row reads in.
      expect(head.children[0].getAttribute("aria-hidden")).toBe("true")
      expect(head.children[0].querySelector("[data-icon]")).toBeTruthy()
      expect(head.children[1].textContent).toBe(label)
      expect(card.querySelector("[class*='statValue']")?.textContent).toBe(values[i])
    })
  })

  it("a delta reads +N this period; none reads No change, with the tail apart", async () => {
    mount()
    await screen.findByText("Application pipeline")

    expect(statCard("Applications").querySelector("[class*='statDelta']")?.textContent).toBe("+3 this period")

    const flat = statCard("Followers").querySelector<HTMLElement>("[class*='statDelta']")!
    expect(flat.textContent).toBe("No change this period")
    // The phone layout hides exactly this span, so the line fits half a screen.
    expect(flat.querySelector("[class*='deltaTail']")?.textContent).toBe(" this period")

    // The two cards without a period number carry no delta line at all.
    expect(statCard("Active recruitments").querySelector("[class*='statDelta']")).toBeNull()
    expect(statCard("Recruitment views").querySelector("[class*='statDelta']")).toBeNull()
  })

  it("the grid stays two across on a phone: no one-column rule", () => {
    const css = readFileSync(join(__dirname, "DashboardView.module.css"), "utf8")

    // Every .statGrid rule in the file, with the at-rule it sits in.
    const rules = [...css.matchAll(/\.statGrid\s*\{([^}]*)\}/g)].map((m) => m[1])
    const columns = rules
      .map((body) => body.match(/grid-template-columns:\s*([^;]+);/)?.[1].trim())
      .filter(Boolean)
    expect(columns).toEqual(["repeat(4, 1fr)", "repeat(2, 1fr)"])
    expect(css).not.toMatch(/@media \(max-width: 480px\)\s*\{\s*\.statGrid/)
  })
})

describe("charts", () => {
  it("Applications is brand green; Follower growth is neutral ink, never the Shortlisted violet", async () => {
    mount()
    await screen.findByText("Application pipeline")

    const applications = document.querySelector("[data-chart='Applications']")!
    const followers = document.querySelector("[data-chart='Follower growth']")!
    expect(applications.getAttribute("data-accent")).toBe("var(--color-brand)")
    expect(followers.getAttribute("data-accent")).toBe("var(--color-text-secondary)")
    expect(followers.getAttribute("data-accent")?.toLowerCase()).not.toContain("#7c3aed")
  })
})

describe("pipeline", () => {
  it("keeps every stage's colour, in pipeline order", async () => {
    mount()
    const title = await screen.findByText("Application pipeline")
    const panel = title.closest<HTMLElement>("[class*='panelHead']")!.parentElement!

    const rows = within(panel).getAllByRole("listitem")
    expect(rows.map((row) => row.querySelector("[class*='funnelLabel']")?.textContent)).toEqual([
      "Applied",
      "Reviewing",
      "Shortlisted",
      "Confirmed",
      "Selected",
    ])
    // jsdom reads a hex colour back as rgb().
    expect(
      rows.map((row) => row.querySelector<HTMLElement>("[class*='funnelFill']")!.style.background)
    ).toEqual([
      "rgb(37, 99, 235)",
      "rgb(8, 145, 178)",
      "rgb(124, 58, 237)",
      "rgb(180, 83, 9)",
      "var(--color-success)",
    ])
    expect(rows.map((row) => row.querySelector("[class*='funnelCount']")?.textContent)).toEqual([
      "10",
      "5",
      "3",
      "2",
      "1",
    ])
  })
})
