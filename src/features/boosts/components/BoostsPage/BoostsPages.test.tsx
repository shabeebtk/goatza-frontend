// @vitest-environment jsdom
/**
 * The boosts list (tabs that replace the route, rows, pills with words) and
 * the results page (the numbers, the chart's legend, the stop dialog's refund
 * preview by the server's rule, and the toast with what really came back).
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: () => null }))
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  search: "",
}))
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => "/settings/boosts",
  useSearchParams: () => new URLSearchParams(nav.search),
}))
const toast = vi.hoisted(() => ({ show: vi.fn() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => toast }))
vi.mock("@/shared/components/ui", () => ({
  BackHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span /> }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
  default: ({
    open,
    title,
    message,
    confirmLabel,
    onConfirm,
  }: {
    open: boolean
    title: string
    message: string
    confirmLabel: string
    onConfirm: () => void
  }) =>
    open ? (
      <div role="alertdialog" aria-label={title}>
        <p>{message}</p>
        <button type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    ) : null,
}))
vi.mock("@/features/posts/hooks/useLoadMoreSentinel", () => ({
  useLoadMoreSentinel: () => () => {},
}))
vi.mock("../../services/boosts.api", () => ({
  getBoostsApi: vi.fn(),
  getBoostApi: vi.fn(),
  cancelBoostApi: vi.fn(),
}))

import { PERSON_ACCOUNT } from "@/features/plans/billing"

import { cancelBoostApi, getBoostApi, getBoostsApi } from "../../services/boosts.api"
import { boost } from "../../testing"
import BoostResultsPage from "../BoostResultsPage/BoostResultsPage"
import BoostsPage from "./BoostsPage"

const getList = vi.mocked(getBoostsApi)
const getOne = vi.mocked(getBoostApi)
const cancel = vi.mocked(cancelBoostApi)

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  nav.search = ""
  vi.useRealTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("the list", () => {
  it("rows with the preview, the status in words, days left and the results line", async () => {
    getList.mockResolvedValue({ results: [boost()], next_cursor: null })
    wrap(<BoostsPage account={PERSON_ACCOUNT} />)
    const row = await screen.findByRole("link", { name: /Match day highlights/ })
    expect(row.getAttribute("href")).toBe("/settings/boosts/boost-1")
    expect(within(row).getByText("Active")).toBeTruthy()
    expect(within(row).getByText(/Post · 6 days left/)).toBeTruthy()
    expect(within(row).getByText("80 people · 9 taps")).toBeTruthy()
    expect(getList).toHaveBeenCalledWith(PERSON_ACCOUNT, "active", null)
  })

  it("Past is a tab that replaces the route", async () => {
    getList.mockResolvedValue({ results: [], next_cursor: null })
    wrap(<BoostsPage account={PERSON_ACCOUNT} />)
    fireEvent.click(await screen.findByRole("tab", { name: "Past" }))
    expect(nav.router.replace).toHaveBeenCalledWith("/settings/boosts?status=past", {
      scroll: false,
    })
  })

  it("past rows say how they ended", async () => {
    nav.search = "status=past"
    getList.mockResolvedValue({
      results: [
        boost({ id: "s", status: "stopped", ended_at: "2026-12-02T06:00:00Z", days_left: 0 }),
        boost({ id: "c", status: "cancelled", ended_at: "2026-12-02T06:00:00Z", days_left: 0 }),
      ],
      next_cursor: null,
    })
    wrap(<BoostsPage account={PERSON_ACCOUNT} />)
    expect(await screen.findByText("Stopped")).toBeTruthy()
    expect(screen.getByText("Cancelled")).toBeTruthy()
    expect(screen.getAllByText(/Ended 2 Dec 2026/)).toHaveLength(2)
    expect(getList).toHaveBeenCalledWith(PERSON_ACCOUNT, "past", null)
  })

  it("empty says what boosts are for", async () => {
    getList.mockResolvedValue({ results: [], next_cursor: null })
    wrap(<BoostsPage account={PERSON_ACCOUNT} />)
    expect(
      await screen.findByText(
        "No boosts yet. Boost a trial, a post, your page or your profile to reach more of the right people."
      )
    ).toBeTruthy()
  })
})

describe("the results", () => {
  it("the numbers, a trial's pushes and applications, and the chart's legend", async () => {
    getOne.mockResolvedValue(
      boost({
        target_type: "trial",
        stats: {
          impressions: 120,
          reach: 80,
          taps: 9,
          pushes_sent: 31,
          applications_from_taps: 4,
          daily: [{ date: "2026-11-30", impressions: 70, taps: 4 }],
        },
      })
    )
    wrap(<BoostResultsPage account={PERSON_ACCOUNT} boostId="boost-1" />)
    expect(await screen.findByText("People reached")).toBeTruthy()
    for (const [label, value] of [
      ["People reached", "80"],
      ["Impressions", "120"],
      ["Taps", "9"],
      ["Pushes sent", "31"],
      ["Applications from taps", "4"],
    ]) {
      const stat = screen.getAllByText(label)[0].parentElement as HTMLElement
      expect(within(stat).getByText(value)).toBeTruthy()
    }
    // The legend names both series (not colour alone).
    expect(screen.getAllByText("Impressions").length).toBeGreaterThan(1)
    expect(screen.getByText("Impressions and taps per day")).toBeTruthy()
  })

  it("a stopped boost says why and what came back", async () => {
    getOne.mockResolvedValue(
      boost({ status: "stopped", stop_reason: "admin", refunded_credits: 85, days_left: 0 })
    )
    wrap(<BoostResultsPage account={PERSON_ACCOUNT} boostId="boost-1" />)
    expect(await screen.findByText(/Goatza stopped this boost\. 85 credits back\./)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Stop boost" })).toBeNull()
  })

  it("Stop boost previews the refund by the server's rule: day 1 of 7", async () => {
    const running = boost({ days: 7, credits: 100 })
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(new Date(running.starts_at).getTime() + 60 * 60 * 1000))
    getOne.mockResolvedValue(running)
    cancel.mockResolvedValue({ ...running, status: "cancelled", refunded_credits: 80 })
    wrap(<BoostResultsPage account={PERSON_ACCOUNT} boostId="boost-1" />)

    fireEvent.click(await screen.findByRole("button", { name: "Stop boost" }))
    const dialog = screen.getByRole("alertdialog")
    expect(
      within(dialog).getByText("Stop this boost? About 85 credits come back for the unused days.")
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop boost" }))
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(PERSON_ACCOUNT, "boost-1"))
    // What the server really restored, not the preview.
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: "80 credits are back in your wallet" })
      )
    )
  })

  it("who saw it: 1 person, 2 people", async () => {
    getOne.mockResolvedValue(boost({ audience_estimate: 1 }))
    const first = wrap(<BoostResultsPage account={PERSON_ACCOUNT} boostId="boost-1" />)
    expect(await screen.findByText("About 1 person when it started")).toBeTruthy()
    first.unmount()

    getOne.mockResolvedValue(boost({ audience_estimate: 2 }))
    wrap(<BoostResultsPage account={PERSON_ACCOUNT} boostId="boost-1" />)
    expect(await screen.findByText("About 2 people when it started")).toBeTruthy()
  })

  it("the refund row says the credits once: Back · 171 credits", async () => {
    getOne.mockResolvedValue(
      boost({ status: "cancelled", refunded_credits: 171, days_left: 0 })
    )
    wrap(<BoostResultsPage account={PERSON_ACCOUNT} boostId="boost-1" />)
    const label = await screen.findByText("Back", { selector: "dt" })
    expect(label.nextElementSibling?.textContent).toBe("171 credits")
  })

  it("in its last day nothing comes back", async () => {
    const running = boost({ days: 7, credits: 100 })
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(new Date(running.ends_at).getTime() - 60 * 60 * 1000))
    getOne.mockResolvedValue({ ...running, days_left: 0 })
    wrap(<BoostResultsPage account={PERSON_ACCOUNT} boostId="boost-1" />)
    fireEvent.click(await screen.findByRole("button", { name: "Stop boost" }))
    expect(
      screen.getByText("Stop this boost? About 0 credits come back for the unused days.")
    ).toBeTruthy()
  })
})
