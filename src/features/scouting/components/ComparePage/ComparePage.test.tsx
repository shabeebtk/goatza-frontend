// @vitest-environment jsdom
/** Compare: the columns, every null as a dash, the ids it sends, a bad ?ids=. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { ok, proOverview, scoutEntry } from "../../testing"
import type { CompareItem } from "../../types"
import ComparePage, { DASH, readIds } from "./ComparePage"

const mocks = vi.hoisted(() => ({ get: vi.fn(), search: "" }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui", () => ({ BackHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock("@/features/plans/hooks/usePlans", () => ({ useEntitlements: () => ({ data: undefined }) }))

const full: CompareItem = {
  entry: scoutEntry({ id: "entry-a", rating: 4, stage: "trial", tags: ["Pacy"] }),
  height_cm: 178,
  weight_kg: 70,
  attributes: [{ name: "Preferred foot", data_type: "select", value: "Left" }],
  highlights_count: 3,
  verified_career_count: 2,
  match_summary: {
    total_matches: 4,
    wins: 2,
    losses: 1,
    draws: 1,
    minutes_total: 300,
    average_rating: 3.5,
    form: [3, 4],
    stats: [
      { stat_field_id: "s1", name: "Goals", short_label: "G", unit: "", value_type: "integer", total: "2.00", entries_count: 4, zero_count: 2 },
    ],
  },
}

// A minor (the profile withholds height, weight, attributes), no diary showcase.
const sparse: CompareItem = {
  entry: scoutEntry({
    id: "entry-b",
    rating: null,
    tags: [],
    player: { ...scoutEntry().player, name: "Player entry-b", age_group: null, city: "", primary_position: null, primary_sport: null },
  }),
  height_cm: null,
  weight_kg: null,
  attributes: null,
  highlights_count: 0,
  verified_career_count: 0,
  match_summary: null,
}

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ComparePage />
    </QueryClientProvider>
  )
}

const rowCells = (label: string) => {
  const row = screen.getByRole("rowheader", { name: label }).closest("tr") as HTMLElement
  return within(row).getAllByRole("cell").map((cell) => cell.textContent)
}

beforeEach(() => {
  mocks.get.mockReset()
  mocks.get.mockImplementation((url: string) => {
    if (url === "/scouting/compare") return Promise.resolve(ok({ results: [full, sparse] }))
    if (url === "/scouting/overview") return Promise.resolve(ok(proOverview()))
    return Promise.reject(new Error(url))
  })
  useAuthStore.setState({ user: { id: "u1", role: "coach" } as never, actorType: "user", actorId: null })
})

afterEach(cleanup)

describe("ComparePage", () => {
  it("sends the ids and draws the players as columns, every null a dash", async () => {
    mocks.search = "ids=entry-a,entry-b"
    renderPage()

    expect(await screen.findByRole("columnheader", { name: /Player entry-a/ })).toBeTruthy()
    expect(mocks.get).toHaveBeenCalledWith("/scouting/compare", {
      actor: { type: "user" },
      params: { entry_ids: "entry-a,entry-b" },
    })

    expect(rowCells("Height")).toEqual(["178 cm", DASH])
    expect(rowCells("Weight")).toEqual(["70 kg", DASH])
    expect(rowCells("Attributes")).toEqual(["Preferred foot: Left", DASH])
    expect(rowCells("Age group")).toEqual(["U17", DASH])
    expect(rowCells("Position")).toEqual(["Midfielder", DASH])
    expect(rowCells("City")).toEqual(["Kochi", DASH])
    expect(rowCells("Tags")).toEqual(["Pacy", DASH])
    expect(rowCells("Rating")[1]).toBe(DASH)
    expect(rowCells("Stage")).toEqual(["Trial", "Watching"])
    expect(rowCells("Highlights")).toEqual(["3", "0"])
    expect(rowCells("Verified career")).toEqual(["2", "0"])
    expect(rowCells("Matches")).toEqual(["4", DASH])
    expect(rowCells("Per match")).toEqual(["G 0.50", DASH])
  })

  it("asks for nothing with fewer than two ids", async () => {
    mocks.search = "ids=entry-a"
    renderPage()
    expect(await screen.findByText("Pick 2 or 3 players from a list to compare them.")).toBeTruthy()
    expect(mocks.get).not.toHaveBeenCalledWith("/scouting/compare", expect.anything())
  })

  it("reads ?ids= without blanks or repeats", () => {
    expect(readIds("a, b,,a,c")).toEqual(["a", "b", "c"])
    expect(readIds(null)).toEqual([])
  })
})
