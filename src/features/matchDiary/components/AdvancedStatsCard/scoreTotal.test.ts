import { expect, it } from "vitest"

import { scoreTotal } from "./scoreTotal"

const of = (scored_matches: number, matches = 3) =>
    scoreTotal({ matches, scored_matches, goals_for: 3, goals_against: 1 })

it("says the score only as far as it goes", () => {
    expect(of(0)).toBeNull()
    expect(of(1)).toBe("3–1 in 1 of 3")
    expect(of(3)).toBe("3–1")
})

it("says nothing for a group with no matches", () => {
    expect(of(0, 0)).toBeNull()
})
