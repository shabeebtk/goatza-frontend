// @vitest-environment jsdom

/** The season report: the document, the two ways to take it away, and the plan. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { makeReport, makeRow } from "../../card/cardTestData"
import { httpError } from "../../testing"
import SeasonReportPage from "./SeasonReportPage"

const mocks = vi.hoisted(() => ({
    report: vi.fn(),
    csv: vi.fn(),
    toast: vi.fn(),
    upgrade: vi.fn(),
    replace: vi.fn(),
    season: "2026" as string | null,
}))

vi.mock("next/navigation", () => ({
    useRouter: () => ({ replace: mocks.replace, back: vi.fn(), push: vi.fn() }),
    useSearchParams: () => new URLSearchParams(mocks.season ? { season: mocks.season } : {}),
    usePathname: () => "/matches/report",
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("../../services/matches.api", async (original) => ({
    ...(await original<typeof import("../../services/matches.api")>()),
    fetchSeasonReportApi: mocks.report,
    downloadMatchesCsvApi: mocks.csv,
}))
vi.mock("../../hooks/useMatchFeatures", () => ({
    useMatchFeatures: () => ({
        of: () => ({ locked: true, canUpgrade: true }),
        openUpgrade: mocks.upgrade,
    }),
}))

const open = () =>
    render(
        <QueryClientProvider
            client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
            <SeasonReportPage />
        </QueryClientProvider>
    )
const button = (name: string) => screen.findByRole("button", { name })

beforeEach(() => {
    mocks.season = "2026"
    mocks.report.mockReset().mockResolvedValue(makeReport())
    mocks.csv.mockReset().mockResolvedValue(new Blob(["a"]))
    mocks.toast.mockReset()
    mocks.upgrade.mockReset()
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:csv"), revokeObjectURL: vi.fn() })
    window.print = vi.fn()
})
afterEach(cleanup)

it("puts the whole year in the part that prints, and the buttons outside it", async () => {
    const { container } = open()
    await screen.findByRole("heading", { name: "Aravind K" })
    const paper = container.querySelector("[data-print-root]") as HTMLElement
    const text = paper.textContent ?? ""

    expect(text).toContain("Season 2026 · Striker · Kochi United")
    expect(text).toContain("1 won · 0 drawn · 1 lost · team goals 3–3 in 1 of 2")
    expect(text).toContain("1,790")
    for (const chip of ["1 hat-trick", "2 clean sheets", "1× player of the match"]) {
        expect(within(paper).getByText(chip)).toBeTruthy()
    }
    expect(text).not.toContain("captain")
    expect(within(paper).getByRole("heading", { name: "All 2 matches" })).toBeTruthy()
    expect(within(paper).getAllByText("Kochi United vs Riverside FC")).toHaveLength(2)
    expect(within(paper).getAllByText("W 3–1")).toHaveLength(2)
    // An entry from before scores: its letter.
    expect(within(paper).getByText("L")).toBeTruthy()
    expect(within(paper).getByText("2 May 2026")).toBeTruthy()
    // A month's W–D–L is one figure: it never wraps.
    expect(within(paper).getByText("1–0–1").closest("td")?.className).toContain("keep")

    const print = await button("Save as PDF")
    expect(paper.contains(print)).toBe(false)
    expect(print.closest("[data-print-hide]")).toBeTruthy()
})

it("says team goals plainly when every match has a score, and not at all when none does", async () => {
    const { totals } = makeReport()
    mocks.report.mockResolvedValue(makeReport({ totals: { ...totals, scored_matches: 2 } }))
    const { container, unmount } = open()
    await screen.findByRole("heading", { name: "Aravind K" })
    expect(container.querySelector("[data-print-root] p strong")?.parentElement?.textContent).toMatch(
        /team goals 3–3$/
    )
    unmount()

    mocks.report.mockResolvedValue(makeReport({ totals: { ...totals, scored_matches: 0 } }))
    open()
    await screen.findByRole("heading", { name: "Aravind K" })
    expect(screen.queryByText(/team goals/)).toBeNull()
})

it("says each match again on one line for a phone, without what is empty", async () => {
    open()
    const table = (await screen.findAllByRole("table")).at(-1) as HTMLElement
    const [, first, second] = within(table).getAllByRole("row")
    expect(within(first).getByText("W 3–1 · 90' · 2 G · 1 A · 4★")).toBeTruthy()
    expect(within(first).getByText("9 May")).toBeTruthy()
    // No score, minutes or rating on the old one.
    expect(within(second).getByText("L · 0 G · 0 A")).toBeTruthy()
    // Print still has every column.
    expect(
        within(table)
            .getAllByRole("columnheader")
            .map((th) => th.textContent)
    ).toEqual(["Date", "Match", "Score", "Mins", "Goals", "Assists", "Rating"])
})

it("prints with Save as PDF", async () => {
    open()
    fireEvent.click(await button("Save as PDF"))
    expect(window.print).toHaveBeenCalledTimes(1)
})

it("downloads the year's CSV, and says so when it can't", async () => {
    open()
    fireEvent.click(await button("Download CSV"))
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled())
    expect(mocks.csv).toHaveBeenCalledWith(2026)

    mocks.csv.mockRejectedValueOnce(httpError(500))
    fireEvent.click(await button("Download CSV"))
    await waitFor(() =>
        expect(mocks.toast).toHaveBeenCalledWith(
            expect.objectContaining({ title: "Couldn't download your matches", variant: "error" })
        )
    )
})

it("leaves goals out of a season that has none, such as a cricketer's", async () => {
    const none = { goals: 0, assists: 0, goals_for: 0, goals_against: 0, scored_matches: 0 }
    const report = makeReport()
    mocks.report.mockResolvedValue(
        makeReport({
            totals: { ...report.totals, ...none },
            by_month: [{ ...report.by_month[0], ...none }],
            stats: [],
            matches: [makeRow({ goals: 0, assists: 0 })],
        })
    )
    open()
    await screen.findByRole("heading", { name: "Aravind K" })
    expect(screen.queryByRole("columnheader", { name: "Goals" })).toBeNull()
    expect(screen.queryByText(/team goals/)).toBeNull()
})

it("tells a Free account what it is, and where Pro is", async () => {
    mocks.report.mockRejectedValue(
        httpError(403, {
            message: "Get your season report with Pro.",
            data: {
                code: "plan_required",
                feature: "person.match_report",
                upgrade: { plan: "person_pro" },
            },
        })
    )
    open()
    await screen.findByText("Get your season report with Pro.")
    expect(screen.queryByRole("button", { name: "Save as PDF" })).toBeNull()
    fireEvent.click(await button("See Pro"))
    expect(mocks.upgrade).toHaveBeenCalledWith("report")
})

it("says a year is empty, with nothing to print", async () => {
    const report = makeReport()
    mocks.season = "2024"
    mocks.report.mockResolvedValue(
        makeReport({ season: 2024, totals: { ...report.totals, matches: 0 }, matches: [] })
    )
    open()
    await screen.findByText("No matches logged in 2024.")
    expect(screen.queryByRole("button", { name: "Save as PDF" })).toBeNull()
})

it("offers another try when it couldn't load", async () => {
    mocks.report.mockRejectedValueOnce(httpError(400))
    open()
    fireEvent.click(await button("Try again"))
    await screen.findByRole("heading", { name: "Aravind K" })
})
