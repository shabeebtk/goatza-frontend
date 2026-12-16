import { describe, expect, it } from "vitest"

import { DEFAULT_MATCH_TYPE, emptyMatchEntryForm } from "./types"

/**
 * Most matches a player logs without picking a type are friendlies, and
 * "Other" read as "something went wrong" in the diary. The backend default
 * moved with it (matches 0002), so the two agree on a match logged either way.
 */
describe("the default match type", () => {
  it("is friendly", () => {
    expect(DEFAULT_MATCH_TYPE).toBe("friendly")
  })

  it("is what a new entry starts with", () => {
    expect(emptyMatchEntryForm().match_type).toBe("friendly")
  })

  it("a type the player chose is kept", () => {
    expect(emptyMatchEntryForm({ match_type: "league" }).match_type).toBe("league")
  })
})
