// @vitest-environment jsdom

/**
 * useToggleSaveRecruitment reaches a Promoted trial: Discover's own `promoted`
 * and the home feed pages' `promoted` entries, which the cards are drawn
 * from. What it did not touch keeps its reference.
 */

import { QueryClient, QueryClientProvider, type InfiniteData } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { PromotedFeedItem, PromotedItem } from "@/features/boosts/types"

import type { RecruitmentDiscoverResponse } from "../services/recruitments.api"
import { useToggleSaveRecruitment } from "./useRecruitments"

const mocks = vi.hoisted(() => ({ toggle: vi.fn(), show: vi.fn() }))
vi.mock("../services/saved.api", () => ({
  toggleSaveRecruitmentApi: (...args: unknown[]) => mocks.toggle(...args),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({
  useToast: () => ({ show: mocks.show }),
}))

type Row = { id: string; title: string; is_saved: boolean }

const row = (id: string, saved = false): Row => ({ id, title: `Trial ${id}`, is_saved: saved })

const promotedTrial = (id: string): PromotedItem => ({
  boost_id: `boost-${id}`,
  type: "trial",
  promoted: true,
  item: row(id),
})

const DISCOVER_KEY = ["recruitments", "discover", "user", { max_distance_km: 50 }]
const FEED_KEY = ["feed", "list", "user:u1"]

type FeedPage = { results: unknown[]; next_cursor: string | null; promoted?: PromotedFeedItem[] }

let qc: QueryClient

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

function seed() {
  const otherPromo = promotedTrial("other")
  const discover = {
    recommended: [row("r1")],
    closing_soon: [],
    near_you: [],
    new_this_week: [],
    max_distance_km: 50,
    is_personalized: true,
    missing_profile_fields: [],
    promoted: [promotedTrial("t1"), otherPromo],
  } as unknown as RecruitmentDiscoverResponse
  qc.setQueryData(DISCOVER_KEY, discover)

  const postEntry: PromotedFeedItem = {
    boost_id: "boost-post",
    type: "post",
    promoted: true,
    position: 3,
    item: { id: "t1" },
  }
  const plainPage: FeedPage = { results: [], next_cursor: null }
  qc.setQueryData<InfiniteData<FeedPage>>(FEED_KEY, {
    pages: [
      {
        results: [],
        next_cursor: "c1",
        promoted: [{ ...promotedTrial("t1"), position: 3 }, postEntry],
      },
      plainPage,
    ],
    pageParams: [undefined, "c1"],
  })
  return { discover, otherPromo, postEntry, plainPage }
}

async function toggle(id: string) {
  mocks.toggle.mockResolvedValue({ is_saved: true })
  const { result } = renderHook(() => useToggleSaveRecruitment(), { wrapper })
  await act(async () => {
    result.current.mutate(id)
  })
  await waitFor(() => expect(mocks.toggle).toHaveBeenCalledWith(id))
}

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mocks.toggle.mockReset()
  mocks.show.mockReset()
})

afterEach(() => {
  cleanup()
})

describe("useToggleSaveRecruitment and Promoted trials", () => {
  it("flips a promoted trial in Discover's promoted, and nothing else there", async () => {
    const { discover, otherPromo } = seed()
    await toggle("t1")

    const after = qc.getQueryData<RecruitmentDiscoverResponse>(DISCOVER_KEY)!
    expect((after.promoted![0].item as Row).is_saved).toBe(true)
    expect(after.promoted![1]).toBe(otherPromo)
    // The rails did not hold it: same arrays.
    expect(after.recommended).toBe(discover.recommended)
    expect(after.closing_soon).toBe(discover.closing_soon)
  })

  it("flips a promoted trial in a feed page's promoted, and nothing else there", async () => {
    const { postEntry, plainPage } = seed()
    await toggle("t1")

    const after = qc.getQueryData<InfiniteData<FeedPage>>(FEED_KEY)!
    const [trialEntry, postAfter] = after.pages[0].promoted!
    expect((trialEntry.item as Row).is_saved).toBe(true)
    // A post with the same id is not a trial: untouched.
    expect(postAfter).toBe(postEntry)
    expect(after.pages[1]).toBe(plainPage)
  })

  it("a trial in a Discover rail still flips, and the promoted list keeps its reference", async () => {
    const { discover } = seed()
    await toggle("r1")

    const after = qc.getQueryData<RecruitmentDiscoverResponse>(DISCOVER_KEY)!
    expect((after.recommended[0] as unknown as Row).is_saved).toBe(true)
    expect(after.promoted).toBe(discover.promoted)
  })
})
