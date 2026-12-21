/**
 * A group's goals for and against, said only as far as it is true. Matches
 * logged before scores existed have none, so a total can speak for some of them:
 * "3–1" when every match has a score, "3–1 in 1 of 3" when some do, and null
 * (show nothing) when none do.
 */
export const scoreTotal = (row: {
    matches: number
    scored_matches: number
    goals_for: number
    goals_against: number
}): string | null => {
    if (row.scored_matches <= 0) return null
    const score = `${row.goals_for}–${row.goals_against}`
    return row.scored_matches >= row.matches
        ? score
        : `${score} in ${row.scored_matches} of ${row.matches}`
}
