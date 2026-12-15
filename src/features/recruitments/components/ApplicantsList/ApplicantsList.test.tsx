// @vitest-environment jsdom
/**
 * Screening leaves out the players already marked Not shortlisted until its
 * chip is on: what the server is asked for, what the tab counts, and what an
 * emptied list says.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  params: [] as { status: string[] }[],
  counts: {} as Record<string, number>,
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/organization/admin/org-1/recruitments/r-1",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: vi.fn() }) }))
vi.mock("@/features/profile/hooks/useSportsQueries", () => ({ useSportPositions: () => ({ data: [] }) }))
vi.mock("../../hooks/useAnnouncements", () => ({
  useMessageApplicants: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock("../../hooks/useRecruitments", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false })
  return {
    useCanSpeakForOrg: () => false,
    useBulkUpdateApplicationStatus: mutation,
    useBulkUpdateApplicationFee: mutation,
    useUpdateApplicationStatus: mutation,
    useRecruitmentApplicants: (_id: string, params: { status: string[] }) => {
      mocks.params.push(params)
      return {
        data: { pages: [{ results: [], count: 0, status_counts: mocks.counts }] },
        isLoading: false,
        isError: false,
        isFetchingNextPage: false,
        hasNextPage: false,
        fetchNextPage: vi.fn(),
      }
    },
  }
})
vi.mock("../ApplicantDetailDrawer/ApplicantDetailDrawer", () => ({ default: () => null }))
vi.mock("../ApplicantFiltersSheet/ApplicantFiltersSheet", () => ({ default: () => null }))
vi.mock("../DownloadApplicantsSheet/DownloadApplicantsSheet", () => ({ default: () => null }))
vi.mock("@/features/highlights/components/HighlightPipelineViewer/HighlightPipelineViewer", () => ({
  default: () => null,
}))
vi.mock("@/features/highlights/components/HighlightViewerActions/HighlightViewerActions", () => ({
  default: () => null,
}))
vi.mock("@/features/highlights/components/HighlightsChip/HighlightsChip", () => ({ default: () => null }))

import ApplicantsList from "./ApplicantsList"

const asked = () => mocks.params[mocks.params.length - 1].status
const tab = (name: RegExp) => screen.getByRole("tab", { name })
const chip = () => screen.getByRole("button", { name: "Not shortlisted (12)" })

beforeEach(() => {
  mocks.params = []
  mocks.counts = { applied: 4, reviewing: 1, shortlisted: 3, not_shortlisted: 12, trial_confirmed: 2 }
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

describe("the Not shortlisted chip", () => {
  it("is off at first: the server is not asked for them and the tab doesn't count them", () => {
    render(<ApplicantsList recruitmentId="r-1" />)

    expect(chip().getAttribute("aria-pressed")).toBe("false")
    expect(asked()).toEqual(["applied", "reviewing", "shortlisted"])
    expect(tab(/Screening/).textContent).toBe("Screening8")
  })

  it("on, asks for them too and counts everybody; off again, goes back", () => {
    render(<ApplicantsList recruitmentId="r-1" />)

    fireEvent.click(chip())
    expect(chip().getAttribute("aria-pressed")).toBe("true")
    expect(asked()).toEqual(["applied", "reviewing", "shortlisted", "not_shortlisted"])
    expect(tab(/Screening/).textContent).toBe("Screening20")

    fireEvent.click(chip())
    expect(asked()).toEqual(["applied", "reviewing", "shortlisted"])
  })

  it("belongs to Screening only", () => {
    render(<ApplicantsList recruitmentId="r-1" />)

    fireEvent.click(tab(/Confirmed/))
    expect(screen.queryByRole("button", { name: /Not shortlisted/ })).toBeNull()
    expect(asked()).not.toContain("not_shortlisted")
  })

  it("is not drawn with nobody behind it", () => {
    mocks.counts = { applied: 4 }
    render(<ApplicantsList recruitmentId="r-1" />)
    expect(screen.queryByRole("button", { name: /Not shortlisted/ })).toBeNull()
  })

  it("never says nobody applied when the rest are behind the chip", () => {
    mocks.counts = { not_shortlisted: 12 }
    render(<ApplicantsList recruitmentId="r-1" />)

    expect(screen.getByText("No one left to screen")).toBeTruthy()
    expect(screen.queryByText("No applicants yet")).toBeNull()
  })
})
