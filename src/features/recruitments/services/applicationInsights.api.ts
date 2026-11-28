import api from "@/core/api/axios"

/**
 * GET /recruitments/applications/<id>/insights: the applicant's own view of
 * one application (Pro: person.application_insights). Locked is still 200,
 * with the numbers a Free player gets and nulls for the rest.
 */
export type ApplicationMatch = {
  sport_match: "primary" | "other" | "none"
  /** null when either side lists no positions. */
  position_match: boolean | null
  your_positions: string[]
  wanted_positions: string[]
  distance_km: number | null
  is_remote: boolean
  /** null when the birth year is unknown. */
  age_eligible: boolean | null
  age_category: string | null
  based_on: "profile_today"
}

export type ApplicationInsights =
  | {
      locked: true
      applicants_count: number
      seen_by_club_at: null
      applied_rank: null
      match: null
    }
  | {
      locked: false
      applicants_count: number
      seen_by_club_at: string | null
      applied_rank: number
      match: ApplicationMatch
    }

/** The Pro feature behind the sheet. */
export const APPLICATION_INSIGHTS_FEATURE = "person.application_insights"

export const getApplicationInsightsApi = async (
  applicationId: string
): Promise<ApplicationInsights> => {
  // The applicant's own: made as the person whoever is active.
  const res = await api.get(`/recruitments/applications/${applicationId}/insights`, {
    actor: { type: "user" },
  })
  return res.data.data
}
