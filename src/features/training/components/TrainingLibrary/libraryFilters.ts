/**
 * The library's filters, in the URL query string so a refresh or a shared
 * link keeps them, and back from an exercise lands on the same list.
 * Pure: parse and serialise, no React.
 */

import type { ExerciseFilters } from "../../types"

export type LibraryTab = "all" | "mine"

export type LibraryState = {
    tab: LibraryTab
    q: string
    sport: string
    category: string
    level: string
    space: string
    measure: string
    equipment: string[]
    fits: boolean
}

export const EMPTY_LIBRARY: LibraryState = {
    tab: "all",
    q: "",
    sport: "",
    category: "",
    level: "",
    space: "",
    measure: "",
    equipment: [],
    fits: false,
}

export const parseLibraryQuery = (search: string): LibraryState => {
    const params = new URLSearchParams(search)
    return {
        tab: params.get("tab") === "mine" ? "mine" : "all",
        q: (params.get("q") ?? "").slice(0, 80),
        sport: params.get("sport") ?? "",
        category: params.get("category") ?? "",
        level: params.get("level") ?? "",
        space: params.get("space") ?? "",
        measure: params.get("measure") ?? "",
        equipment: (params.get("equipment") ?? "").split(",").map((key) => key.trim()).filter(Boolean),
        fits: params.get("fits") === "1",
    }
}

export const libraryQuery = (state: LibraryState): string => {
    const params = new URLSearchParams()
    if (state.tab === "mine") params.set("tab", "mine")
    if (state.q.trim()) params.set("q", state.q.trim())
    if (state.sport) params.set("sport", state.sport)
    if (state.category) params.set("category", state.category)
    if (state.level) params.set("level", state.level)
    if (state.space) params.set("space", state.space)
    if (state.measure) params.set("measure", state.measure)
    if (state.equipment.length) params.set("equipment", state.equipment.join(","))
    if (state.fits) params.set("fits", "1")
    const text = params.toString()
    return text ? `?${text}` : ""
}

/** How many of the sheet's filters are on (the Filters button's badge). */
export const sheetFilterCount = (state: LibraryState): number =>
    [state.level, state.space, state.measure].filter(Boolean).length + (state.equipment.length ? 1 : 0) + (state.fits ? 1 : 0)

export const toExerciseFilters = (state: LibraryState): ExerciseFilters => ({
    sport_id: state.sport || undefined,
    category: state.category || undefined,
    level: state.level || undefined,
    space: state.space || undefined,
    measure: state.measure || undefined,
    equipment: state.equipment.length ? state.equipment : undefined,
    q: state.q.trim() || undefined,
    mine: state.tab === "mine" || undefined,
    fits: state.fits || undefined,
})
