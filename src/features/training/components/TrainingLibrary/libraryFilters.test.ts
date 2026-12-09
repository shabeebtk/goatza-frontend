/**
 * The library's filters in the URL. What this pins: parse and serialise are
 * inverses for a full state, empty values never reach the URL, junk is read
 * safely (an unknown tab is "all", a long search is cut to 80), the Filters
 * badge counts only the sheet's filters, and the API filters leave empties out.
 */

import { describe, expect, it } from "vitest"

import {
    EMPTY_LIBRARY,
    libraryQuery,
    parseLibraryQuery,
    sheetFilterCount,
    toExerciseFilters,
    type LibraryState,
} from "./libraryFilters"

const full: LibraryState = {
    tab: "mine",
    q: "toe taps",
    sport: "football",
    category: "ball",
    level: "beginner",
    space: "small",
    measure: "reps",
    equipment: ["ball", "cones"],
    fits: true,
}

describe("parseLibraryQuery", () => {
    it("an empty query is the empty state", () => {
        expect(parseLibraryQuery("")).toEqual(EMPTY_LIBRARY)
        expect(parseLibraryQuery("?")).toEqual(EMPTY_LIBRARY)
    })

    it("reads junk safely", () => {
        const state = parseLibraryQuery(`?tab=secret&fits=yes&equipment=ball,%20,cones,&q=${"a".repeat(100)}`)
        expect(state.tab).toBe("all")
        expect(state.fits).toBe(false)
        expect(state.equipment).toEqual(["ball", "cones"])
        expect(state.q).toHaveLength(80)
    })
})

describe("libraryQuery", () => {
    it("the empty state is no query at all", () => {
        expect(libraryQuery(EMPTY_LIBRARY)).toBe("")
        expect(libraryQuery({ ...EMPTY_LIBRARY, q: "   " })).toBe("")
    })

    it("writes every filter and trims the search", () => {
        expect(libraryQuery({ ...full, q: "  toe taps " })).toBe(
            "?tab=mine&q=toe+taps&sport=football&category=ball&level=beginner&space=small&measure=reps&equipment=ball%2Ccones&fits=1"
        )
    })

    it("round-trips", () => {
        expect(parseLibraryQuery(libraryQuery(full))).toEqual(full)
    })
})

describe("sheetFilterCount", () => {
    it("counts level, space, measure, equipment (once) and fits; not tab, search, sport or category", () => {
        expect(sheetFilterCount(EMPTY_LIBRARY)).toBe(0)
        expect(sheetFilterCount(full)).toBe(5)
        expect(sheetFilterCount({ ...EMPTY_LIBRARY, tab: "mine", q: "x", sport: "football", category: "ball" })).toBe(0)
        expect(sheetFilterCount({ ...EMPTY_LIBRARY, equipment: ["a", "b", "c"] })).toBe(1)
    })
})

describe("toExerciseFilters", () => {
    it("leaves empty values out", () => {
        expect(toExerciseFilters(EMPTY_LIBRARY)).toEqual({
            sport_id: undefined,
            category: undefined,
            level: undefined,
            space: undefined,
            measure: undefined,
            equipment: undefined,
            q: undefined,
            mine: undefined,
            fits: undefined,
        })
    })

    it("maps the state to the API's names", () => {
        expect(toExerciseFilters({ ...full, q: " toe " })).toEqual({
            sport_id: "football",
            category: "ball",
            level: "beginner",
            space: "small",
            measure: "reps",
            equipment: ["ball", "cones"],
            q: "toe",
            mine: true,
            fits: true,
        })
    })
})
