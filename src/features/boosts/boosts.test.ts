/**
 * The pure pieces: the refund preview (the server's rule), the words, the
 * routes, the refusals, and where promoted items go among organic results.
 */

import { AxiosError, type AxiosResponse } from "axios"
import { describe, expect, it } from "vitest"

import type { Post } from "@/features/posts/services/posts.api"

import {
  ALREADY_BOOSTED_MESSAGE,
  boostErrorSentence,
  boostResultsHref,
  boostedLabel,
  boostsHref,
  creditsBackToast,
  daysLeftLabel,
  estimateLine,
  reachLine,
  refundPreview,
  shortLine,
  shortfallOf,
  stopConfirmMessage,
  walletHref,
  whoWords,
  wholeDaysLeft,
} from "./boosts"
import { feedRows, firstPagePromoted } from "./promoted"
import { boost, promotedFeedPage, promotedProfile } from "./testing"

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

function refusal(status: number, data: unknown) {
  return new AxiosError("refused", "ERR", undefined, undefined, {
    status,
    data,
  } as AxiosResponse)
}

describe("the refund preview (the server's rule)", () => {
  const seven = boost({ days: 7, credits: 100 })
  const starts = new Date(seven.starts_at).getTime()

  it("gives 6/7 back, rounded down, on day 1 of 7", () => {
    const now = starts + HOUR
    expect(wholeDaysLeft(seven, now)).toBe(6)
    expect(refundPreview(seven, now)).toBe(85)
  })

  it("gives nothing back in the last day", () => {
    const now = new Date(seven.ends_at).getTime() - HOUR
    expect(wholeDaysLeft(seven, now)).toBe(0)
    expect(refundPreview(seven, now)).toBe(0)
  })

  it("never counts more days than the boost has, nor fewer than none", () => {
    expect(wholeDaysLeft(seven, starts - 3 * DAY)).toBe(7)
    expect(wholeDaysLeft(seven, starts + 30 * DAY)).toBe(0)
  })

  it("says it in the stop dialog", () => {
    expect(stopConfirmMessage(85)).toBe(
      "Stop this boost? About 85 credits come back for the unused days."
    )
    expect(stopConfirmMessage(1)).toBe(
      "Stop this boost? About 1 credit comes back for the unused days."
    )
  })
})

describe("words", () => {
  it("the estimate line, with and without a place", () => {
    expect(estimateLine(340, "Kochi")).toBe("About 340 people · near Kochi")
    expect(estimateLine(1, "")).toBe("About 1 person")
  })

  it("days left and the boosted state", () => {
    expect(daysLeftLabel(6)).toBe("6 days left")
    expect(daysLeftLabel(1)).toBe("1 day left")
    expect(daysLeftLabel(0)).toBe("Ends today")
    expect(boostedLabel({ days_left: 6 })).toBe("Boosted · 6 days left")
  })

  it("reach, taps and credits back", () => {
    expect(reachLine({ reach: 80, taps: 9 })).toBe("80 people · 9 taps")
    expect(reachLine({ reach: 1, taps: 1 })).toBe("1 person · 1 tap")
    expect(creditsBackToast(85)).toBe("85 credits are back in your wallet")
    expect(creditsBackToast(1)).toBe("1 credit is back in your wallet")
    expect(shortLine(300, 120)).toBe("You need 180 more.")
  })

  it("who, per type", () => {
    expect(whoWords("trial", "players")).toBe("Players this trial suits")
    expect(whoWords("page", "players")).toBe("Players & parents")
    expect(whoWords("post", "coaches_scouts")).toBe("Coaches & scouts")
    expect(whoWords("profile", null)).toBe("Clubs, coaches and scouts")
  })
})

describe("routes", () => {
  it("a person's and a club's", () => {
    expect(boostsHref({ kind: "person" })).toBe("/settings/boosts")
    expect(boostResultsHref({ kind: "organization", orgId: "o1" }, "b1")).toBe(
      "/organization/admin/o1/boosts/b1"
    )
    expect(walletHref({ kind: "person" })).toBe("/settings/billing/credits")
  })
})

describe("refusals", () => {
  it("already_boosted has its own sentence; the rest are the server's", () => {
    expect(
      boostErrorSentence(refusal(409, { message: "x", data: { code: "already_boosted" } }))
    ).toBe(ALREADY_BOOSTED_MESSAGE)
    expect(
      boostErrorSentence(
        refusal(400, { message: "Add a location first, so we know who's nearby.", data: { code: "no_location" } })
      )
    ).toBe("Add a location first, so we know who's nearby.")
  })

  it("reads the shortfall off not_enough_credits only", () => {
    expect(
      shortfallOf(refusal(400, { data: { code: "not_enough_credits", balance: 40, needed: 100 } }))
    ).toEqual({ balance: 40, needed: 100 })
    expect(shortfallOf(refusal(400, { data: { code: "invalid" } }))).toBeNull()
  })
})

describe("where promoted items go", () => {
  const post = (id: string) => ({ id }) as Post

  it("at the position in its own page, the organic order untouched", () => {
    const rows = feedRows([
      { results: ["a", "b", "c", "d", "e"].map(post), promoted: [promotedFeedPage(3)] },
    ])
    expect(rows.map((row) => (row.kind === "post" ? row.post.id : "P"))).toEqual([
      "a", "b", "c", "P", "d", "e",
    ])
  })

  it("clamps to a short page and keeps keys unique across pages", () => {
    const rows = feedRows([
      { results: ["a", "b", "c", "d"].map(post), promoted: [promotedFeedPage(3)] },
      { results: ["e", "f"].map(post), promoted: [promotedFeedPage(3)] },
    ])
    expect(rows.map((row) => (row.kind === "post" ? row.post.id : "P"))).toEqual([
      "a", "b", "c", "P", "d", "e", "f", "P",
    ])
    const keys = rows.map((row) => row.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toContain("promoted:0:boost-org-9")
    expect(keys).toContain("promoted:1:boost-org-9")
  })

  it("dedupes organic posts across pages exactly as before", () => {
    const rows = feedRows([
      { results: ["a", "b"].map(post) },
      { results: ["b", "c"].map(post), promoted: [] },
    ])
    expect(rows.map((row) => row.key)).toEqual(["a", "b", "c"])
  })

  it("Explore takes at most two from the first page, and none when absent", () => {
    expect(firstPagePromoted(undefined)).toEqual([])
    expect(firstPagePromoted([{ promoted: undefined }])).toEqual([])
    const three = [promotedProfile("1"), promotedProfile("2"), promotedProfile("3")]
    expect(firstPagePromoted([{ promoted: three }, { promoted: three }])).toHaveLength(2)
  })
})
