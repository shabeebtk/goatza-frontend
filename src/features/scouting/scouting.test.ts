/** The pure rules: who sees Watch, the tag rules, the filters in the URL. */

import { describe, expect, it } from "vitest"

import {
  addTag,
  canShowWatch,
  filtersQuery,
  hasActiveFilters,
  playerMeta,
  readFilters,
  workspaceHref,
} from "./scouting"
import { DEFAULT_FILTERS } from "./types"

const base = {
  viewerRole: "scout",
  actorType: "user",
  profileRole: "player",
  isMe: false,
  isPublicView: false,
  isBlockedByMe: false,
}

describe("canShowWatch", () => {
  it.each(["coach", "scout"])("shows for a %s acting as themselves on a player", (role) => {
    expect(canShowWatch({ ...base, viewerRole: role })).toBe(true)
  })

  it.each([
    ["a player viewer", { viewerRole: "player" }],
    ["an org_user viewer", { viewerRole: "org_user" }],
    ["an org actor", { actorType: "organization" }],
    ["their own profile", { isMe: true }],
    ["a coach's profile", { profileRole: "coach" }],
    ["the logged-out view", { isPublicView: true, viewerRole: undefined }],
    ["a profile they blocked", { isBlockedByMe: true }],
  ])("hides for %s", (_label, patch) => {
    expect(canShowWatch({ ...base, ...patch })).toBe(false)
  })
})

describe("addTag", () => {
  it("trims, and keeps the first spelling of a case-insensitive repeat", () => {
    expect(addTag([], "  Pacy  ").tags).toEqual(["Pacy"])
    expect(addTag(["Pacy"], "pacy").tags).toEqual(["Pacy"])
  })

  it("refuses a tag over 24 characters", () => {
    const result = addTag([], "x".repeat(25))
    expect(result.tags).toEqual([])
    expect(result.error).toMatch(/24/)
  })

  it("refuses a sixth tag", () => {
    const result = addTag(["a", "b", "c", "d", "e"], "f")
    expect(result.tags).toHaveLength(5)
    expect(result.error).toMatch(/5/)
  })

  it("ignores an empty tag", () => {
    expect(addTag(["a"], "   ")).toEqual({ tags: ["a"] })
  })
})

describe("filters in the URL", () => {
  it("reads what is valid and drops the rest", () => {
    const params = new URLSearchParams("stage=trial&tag=Pacy&min_rating=3&q=ab&sort=rating")
    expect(readFilters(params)).toEqual({
      stage: "trial",
      tag: "Pacy",
      minRating: 3,
      q: "ab",
      sort: "rating",
    })
    expect(readFilters(new URLSearchParams("stage=nope&min_rating=9&sort=x"))).toEqual(DEFAULT_FILTERS)
  })

  it("writes only what differs from the defaults", () => {
    expect(filtersQuery("l1", DEFAULT_FILTERS)).toBe("list=l1")
    expect(filtersQuery(null, { ...DEFAULT_FILTERS, stage: "signed", minRating: 4, q: " x " })).toBe(
      "stage=signed&min_rating=4&q=x"
    )
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, tag: "a" })).toBe(true)
  })
})

describe("display", () => {
  it("builds the card's meta line from what the player has", () => {
    expect(
      playerMeta({ primary_position: "Midfielder", primary_sport: "Football", age_group: "U17", city: "Kochi" })
    ).toBe("Midfielder · U17 · Kochi")
    expect(playerMeta({ primary_position: null, primary_sport: "Football", age_group: null, city: "" })).toBe(
      "Football"
    )
  })

  it("sends a coach to /coaching and a scout to /scouting", () => {
    expect(workspaceHref("coach")).toBe("/coaching")
    expect(workspaceHref("scout")).toBe("/scouting")
  })
})
