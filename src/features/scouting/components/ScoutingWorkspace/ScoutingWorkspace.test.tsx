// @vitest-environment jsdom
/**
 * The workspace on Free (the meter, PRO chips opening the upgrade sheet, the
 * entry read-only) and on Pro (a new list, filters in the URL, select mode
 * capped at three), plus the empty state.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"

import { ok, proOverview, scoutEntry, scoutOverview } from "../../testing"
import type { ScoutingOverview, WatchlistEntry } from "../../types"
import { PRO_FIELDS_LINE } from "../EntrySheet/EntrySheet"
import ScoutingWorkspace, { EMPTY_LINE, WORKSPACE_LINE } from "./ScoutingWorkspace"

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  toast: vi.fn(),
  search: "",
}))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post, patch: mocks.patch } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace, back: vi.fn() }),
  usePathname: () => "/scouting",
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/utils/settleViewport", () => ({ settleViewport: () => Promise.resolve() }))
vi.mock("@/features/plans/hooks/usePlans", () => ({ useEntitlements: () => ({ data: undefined }) }))

function route(overview: ScoutingOverview, entries: WatchlistEntry[]) {
  mocks.get.mockImplementation((url: string) => {
    if (url === "/scouting/overview") return Promise.resolve(ok(overview))
    if (url.endsWith("/entries")) return Promise.resolve(ok({ results: entries, next_cursor: null }))
    return Promise.reject(new Error(`unexpected GET ${url}`))
  })
}

const four = ["a", "b", "c", "d"].map((id) => scoutEntry({ id: `entry-${id}` }))

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ScoutingWorkspace title="Scouting" />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  for (const mock of [mocks.get, mocks.post, mocks.patch, mocks.replace, mocks.push, mocks.toast]) {
    mock.mockReset()
  }
  mocks.search = ""
  useUpgradeSheetStore.setState({ payload: null })
  useAuthStore.setState({ user: { id: "u1", role: "scout" } as never, actorType: "user", actorId: null })
  Element.prototype.scrollIntoView = vi.fn()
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

describe("ScoutingWorkspace on Free", () => {
  it("shows the title, the line and the meter with More with Pro", async () => {
    route(scoutOverview({ total_players: 3 }), four.slice(0, 3))
    renderPage()

    expect(screen.getByRole("heading", { name: "Scouting" })).toBeTruthy()
    expect(screen.getByText(WORKSPACE_LINE)).toBeTruthy()
    expect(await screen.findByText("3 of 25 players")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "More with Pro" }))
    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.scout_tools")
  })

  it("the PRO-tagged New list and Compare open the upgrade sheet without a request", async () => {
    route(scoutOverview(), four.slice(0, 2))
    renderPage()
    await screen.findByText("Player entry-a")

    fireEvent.click(screen.getByRole("button", { name: /New list/ }))
    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.scout_tools")
    expect(screen.queryByRole("dialog", { name: "New list" })).toBeNull()

    useUpgradeSheetStore.setState({ payload: null })
    fireEvent.click(screen.getByRole("button", { name: /Compare/ }))
    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.scout_tools")
    expect(screen.queryByRole("button", { name: /Select .* to compare/ })).toBeNull()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it("opens an entry read-only, with no edit fields", async () => {
    route(scoutOverview(), [scoutEntry({ note: "Quick feet", rating: 4 })])
    renderPage()

    fireEvent.click(await screen.findByRole("button", { name: "Open Player entry-1" }))
    const sheet = await screen.findByRole("dialog", { name: "Player entry-1" })
    expect(within(sheet).getByText(PRO_FIELDS_LINE)).toBeTruthy()
    expect(within(sheet).queryByRole("textbox")).toBeNull()
    expect(within(sheet).queryByRole("button", { name: "Save" })).toBeNull()
  })

  it("an empty list points to Explore", async () => {
    route(scoutOverview({ total_players: 0 }), [])
    renderPage()

    expect(await screen.findByText(EMPTY_LINE)).toBeTruthy()
    expect(screen.getByRole("link", { name: "Find players" }).getAttribute("href")).toBe("/explore/players")
  })
})

describe("ScoutingWorkspace on Pro", () => {
  it("has no meter, and New list creates a list and selects it", async () => {
    route(proOverview(), four)
    mocks.post.mockResolvedValue(
      ok({ id: "list-new", name: "Wingers", is_default: false, order: 2, count: 0 }, 201)
    )
    renderPage()
    await screen.findByText("Player entry-a")
    expect(screen.queryByText(/of 25 players/)).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: /New list/ }))
    const sheet = await screen.findByRole("dialog", { name: "New list" })
    fireEvent.change(within(sheet).getByLabelText("List name"), { target: { value: "  Wingers " } })
    fireEvent.click(within(sheet).getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/scouting/lists", { name: "Wingers" }, { actor: { type: "user" } })
    )
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/scouting?list=list-new", { scroll: false }))
  })

  it("writes the filters to the URL", async () => {
    route(proOverview(), four)
    renderPage()
    await screen.findByText("Player entry-a")

    fireEvent.click(screen.getByRole("button", { name: "Trial" }))
    expect(mocks.replace).toHaveBeenLastCalledWith("/scouting?list=list-default&stage=trial", { scroll: false })

    fireEvent.click(screen.getByRole("tab", { name: /U17 strikers/ }))
    expect(mocks.replace).toHaveBeenLastCalledWith("/scouting?list=list-u17", { scroll: false })
  })

  it("reads the filters from the URL and sends them", async () => {
    mocks.search = "list=list-u17&stage=signed&min_rating=3&tag=Pacy&sort=rating"
    route(proOverview(), four)
    renderPage()
    await screen.findByText("Player entry-a")

    expect(mocks.get).toHaveBeenCalledWith("/scouting/lists/list-u17/entries", {
      actor: { type: "user" },
      params: { stage: "signed", tag: "Pacy", min_rating: "3", sort: "rating" },
    })
    expect(screen.getByRole("button", { name: "Signed" }).getAttribute("aria-pressed")).toBe("true")
  })

  it("debounces search into the URL", async () => {
    route(proOverview(), four)
    renderPage()
    await screen.findByText("Player entry-a")
    vi.useFakeTimers()
    try {
      fireEvent.change(screen.getByLabelText("Search this list"), { target: { value: "asha" } })
      expect(mocks.replace).not.toHaveBeenCalled()
      vi.advanceTimersByTime(300)
      expect(mocks.replace).toHaveBeenCalledWith("/scouting?list=list-default&q=asha", { scroll: false })
    } finally {
      vi.useRealTimers()
    }
  })

  it("select mode caps the picks at three, and Compare opens the comparison", async () => {
    route(proOverview(), four)
    renderPage()
    await screen.findByText("Player entry-a")

    fireEvent.click(screen.getByRole("button", { name: /Compare/ }))
    for (const id of ["a", "b", "c", "d"]) {
      fireEvent.click(screen.getByRole("button", { name: `Select Player entry-${id} to compare` }))
    }

    expect(screen.getByRole("button", { name: "Select Player entry-c to compare" }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "Select Player entry-d to compare" }).getAttribute("aria-pressed")).toBe("false")
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Compare up to 3 players" }))

    fireEvent.click(screen.getByRole("button", { name: "Compare (3)" }))
    expect(mocks.push).toHaveBeenCalledWith("/scouting/compare?ids=entry-a,entry-b,entry-c")
  })
})
