// @vitest-environment jsdom
/** The report: every entry with its full note, the print button, the sort it asks for. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { ok, proOverview, scoutEntry } from "../../testing"
import type { ScoutReport } from "../../types"
import ReportPage from "./ReportPage"

const mocks = vi.hoisted(() => ({ get: vi.fn(), search: "" }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui", () => ({ BackHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock("@/features/plans/hooks/usePlans", () => ({ useEntitlements: () => ({ data: undefined }) }))

const report: ScoutReport = {
  list: { id: "list-u17", name: "U17 strikers" },
  generated_at: "2026-11-27T09:00:00Z",
  owner_name: "Cora Coach",
  entries: [
    scoutEntry({ id: "entry-a", rating: 5, stage: "signed", tags: ["Pacy", "Leader"], note: "Line one\nLine two of a long note" }),
    scoutEntry({ id: "entry-b" }),
    scoutEntry({ id: "entry-c", note: "Watch again in March" }),
  ],
}

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReportPage listId="list-u17" />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  mocks.get.mockReset()
  mocks.get.mockImplementation((url: string) => {
    if (url === "/scouting/lists/list-u17/report") return Promise.resolve(ok(report))
    if (url === "/scouting/overview") return Promise.resolve(ok(proOverview()))
    return Promise.reject(new Error(url))
  })
  useAuthStore.setState({ user: { id: "u1", role: "scout" } as never, actorType: "user", actorId: null })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("ReportPage", () => {
  it("renders every entry, the byline and the full note", async () => {
    renderPage()

    expect(await screen.findByRole("heading", { level: 1, name: "U17 strikers" })).toBeTruthy()
    expect(screen.getByText("Prepared by Cora Coach · 27 Nov 2026")).toBeTruthy()
    for (const id of ["entry-a", "entry-b", "entry-c"]) {
      expect(screen.getByRole("heading", { level: 2, name: `Player ${id}` })).toBeTruthy()
    }
    expect(screen.getByText(/Line one\s+Line two of a long note/)).toBeTruthy()
    expect(screen.getByText("Watch again in March")).toBeTruthy()
    expect(screen.getByText("Signed")).toBeTruthy()
    expect(screen.getByText("5 / 5")).toBeTruthy()
    expect(screen.getByText("Pacy, Leader")).toBeTruthy()
    expect(document.querySelector("[data-print-root]")).toBeTruthy()
  })

  it("Print or save as PDF calls window.print", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {})
    renderPage()

    fireEvent.click(await screen.findByRole("button", { name: "Print or save as PDF" }))
    expect(print).toHaveBeenCalledTimes(1)
  })

  it("asks for the list's current sort", async () => {
    mocks.search = "sort=rating"
    renderPage()
    await screen.findByRole("heading", { level: 1, name: "U17 strikers" })
    expect(mocks.get).toHaveBeenCalledWith("/scouting/lists/list-u17/report", {
      actor: { type: "user" },
      params: { sort: "rating" },
    })
    mocks.search = ""
  })
})
