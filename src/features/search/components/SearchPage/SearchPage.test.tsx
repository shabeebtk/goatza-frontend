// @vitest-environment jsdom
/**
 * /search before anything is typed: a start screen, not a blank page. What
 * this pins: recent searches only when there are some, and otherwise one line
 * saying what can be searched (no big magnifier); Quick picks into the explore
 * lists and open trials, in the active account's route space, with Open trials
 * left out for a club; the Explore page's nearby players rail and Academies
 * rail, mounted ONLY while idle so a search never runs their queries under its
 * own; one character is still idle; a real query swaps all of it for the
 * results, and a query with nothing keeps its "No results for …" state.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  replace: vi.fn(),
  recents: [] as string[],
  save: vi.fn(),
  remove: vi.fn(),
  clear: vi.fn(),
  section: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false },
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, back: vi.fn(), push: vi.fn() }),
  usePathname: () => "/search",
  useSearchParams: () => mocks.params,
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@iconify/react", () => ({
  Icon: ({ icon, "aria-hidden": hidden }: { icon: string; "aria-hidden"?: boolean | "true" }) => (
    <span data-icon={icon} aria-hidden={hidden} />
  ),
}))
vi.mock("@/features/explore/components/PlayersRail/PlayersRail", () => ({
  default: ({ mode }: { mode: string }) => <div data-rail="players" data-mode={mode} />,
}))
vi.mock("@/features/explore/components/OrgsRail/OrgsRail", () => ({
  default: ({ types, nearbyTitle, seeAllHref }: { types: string; nearbyTitle: string; seeAllHref: string }) => (
    <div data-rail="orgs" data-types={types} data-title={nearbyTitle} data-see-all={seeAllHref} />
  ),
}))
vi.mock("../SearchInput/SearchInput", () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Search" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))
vi.mock("../SearchPostsList/SearchPostsList", () => ({ default: () => <div data-results="posts" /> }))
vi.mock("./SearchPlayersRail", () => ({ default: () => <div data-results="players" /> }))
vi.mock("./SearchOrgsRail", () => ({ default: ({ title }: { title: string }) => <div data-results={title} /> }))
vi.mock("../../hooks/useRecentSearches", () => ({
  useRecentSearches: () => ({ recents: mocks.recents, save: mocks.save, remove: mocks.remove, clear: mocks.clear }),
}))
vi.mock("../../hooks/useSearchQueries", () => ({
  MIN_QUERY_LENGTH: 2,
  useSearchPlayers: () => mocks.section,
  useSearchOrgs: () => mocks.section,
  useSearchPosts: () => mocks.section,
}))

import { useAuthStore } from "@/store/auth.store"
import SearchPage from "./SearchPage"

const quickPicks = () => screen.getByRole("navigation", { name: "Quick picks" })
const picks = () =>
  within(quickPicks())
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")])
const rails = () => [...document.querySelectorAll("[data-rail]")]

beforeEach(() => {
  mocks.params = new URLSearchParams()
  mocks.recents = []
  mocks.section = { data: undefined, isLoading: false, isError: false, isFetching: false }
  vi.clearAllMocks()
  useAuthStore.setState({ isOrgAdminView: false, currentOrganization: null } as never)
})

afterEach(cleanup)

describe("the start screen", () => {
  it("no recents: one line saying what can be searched, and no magnifier", () => {
    render(<SearchPage />)

    expect(screen.getByText("Search players, clubs, academies and posts")).toBeTruthy()
    expect(screen.queryByRole("region", { name: "Recent searches" })).toBeNull()
    expect(document.querySelector("[data-icon='mdi:magnify']")).toBeNull()
  })

  it("with recents: the recent list instead of the line, and a tap runs it", () => {
    mocks.recents = ["Kochi FC", "striker"]
    render(<SearchPage />)

    const recent = screen.getByRole("region", { name: "Recent searches" })
    expect(within(recent).getAllByRole("listitem")).toHaveLength(2)
    expect(screen.queryByText("Search players, clubs, academies and posts")).toBeNull()

    fireEvent.click(within(recent).getByRole("button", { name: "striker" }))
    expect(mocks.replace).toHaveBeenCalledWith("/search?q=striker", { scroll: false })
    expect(mocks.save).toHaveBeenCalledWith("striker")
  })

  it("Quick picks go to the explore lists and open trials", () => {
    render(<SearchPage />)

    expect(within(quickPicks()).getByRole("heading", { level: 2 }).textContent).toBe("Quick picks")
    expect(picks()).toEqual([
      ["Players", "/explore/players"],
      ["Academies", "/explore/academies"],
      ["Clubs & teams", "/explore/organizations"],
      ["Open trials", "/recruitments"],
    ])
    // Every chip's icon is decoration: the words are the name.
    within(quickPicks())
      .getAllByRole("link")
      .forEach((link) => expect(link.querySelector("[data-icon]")?.getAttribute("aria-hidden")).toBe("true"))
  })

  it("acting as a club: the picks stay in the club's space, and Open trials goes", () => {
    useAuthStore.setState({ isOrgAdminView: true, currentOrganization: { id: "org-1", username: "dreamfc" } } as never)
    render(<SearchPage />)

    expect(picks()).toEqual([
      ["Players", "/organization/admin/org-1/explore/players"],
      ["Academies", "/organization/admin/org-1/explore/academies"],
      ["Clubs & teams", "/organization/admin/org-1/explore/organizations"],
    ])
  })

  it("the Explore page's rails: players near you, then academies", () => {
    render(<SearchPage />)

    expect(rails().map((rail) => rail.getAttribute("data-rail"))).toEqual(["players", "orgs"])
    expect(rails()[0].getAttribute("data-mode")).toBe("nearby")
    expect(rails()[1].getAttribute("data-types")).toBe("academy")
    expect(rails()[1].getAttribute("data-title")).toBe("Academies")
    expect(rails()[1].getAttribute("data-see-all")).toBe("/explore/academies")
  })

  it("one character is still the start screen", () => {
    mocks.params = new URLSearchParams("q=k")
    render(<SearchPage />)

    expect(quickPicks()).toBeTruthy()
    expect(rails()).toHaveLength(2)
    expect(document.querySelector("[data-results]")).toBeNull()
  })
})

describe("a real query", () => {
  it("swaps the start screen for the results, and the rails are not mounted", () => {
    mocks.params = new URLSearchParams("q=kochi")
    mocks.section = { data: { results: [{ id: "1" }], pages: [{ results: [] }] }, isLoading: false, isError: false, isFetching: false }
    render(<SearchPage />)

    expect(screen.queryByRole("navigation", { name: "Quick picks" })).toBeNull()
    expect(screen.queryByText("Search players, clubs, academies and posts")).toBeNull()
    expect(rails()).toHaveLength(0)
    expect([...document.querySelectorAll("[data-results]")].map((el) => el.getAttribute("data-results"))).toEqual([
      "players",
      "Teams & Clubs",
      "Academies",
      "posts",
    ])
  })

  it("nothing found keeps its own state", () => {
    mocks.params = new URLSearchParams("q=zzzz")
    mocks.section = { data: { results: [], pages: [{ results: [] }] }, isLoading: false, isError: false, isFetching: false }
    render(<SearchPage />)

    const status = screen.getByRole("status")
    expect(status.textContent).toContain("No results for “zzzz”")
    expect(status.querySelector("[data-icon='mdi:magnify-close']")).toBeTruthy()
    expect(rails()).toHaveLength(0)
  })
})
