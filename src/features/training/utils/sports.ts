/**
 * Does a catalog row (category, equipment, goal, exercise, routine) cover a
 * sport? An empty `sport_ids` means every sport, the server's rule too.
 */
export const covers = (sportIds: readonly string[] | null | undefined, sportId: string | null | undefined): boolean => {
    if (!sportIds || sportIds.length === 0) return true
    if (!sportId) return true
    return sportIds.includes(sportId)
}
