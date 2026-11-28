import api from "@/core/api/axios"

/**
 * GET / PATCH /recruitments/alerts/settings: a player's trial alerts. Made AS
 * THE PERSON: a club actor is refused, and the switch is the person's own.
 */
export type TrialAlertDelivery = "instant" | "daily"

export type TrialAlertSettings = {
  enabled: boolean
  radius_km: number
  radius_choices: number[]
  delivery: TrialAlertDelivery
  /** When the daily summary goes, from the server ("6:30 pm"). */
  digest_time_label: string
}

export type TrialAlertSettingsPatch = {
  enabled?: boolean
  radius_km?: number
}

/** The Pro feature behind instant alerts. */
export const INSTANT_TRIAL_ALERTS_FEATURE = "person.instant_trial_alerts"

const asPerson = { actor: { type: "user" as const } }

export const getTrialAlertSettingsApi = async (): Promise<TrialAlertSettings> => {
  const res = await api.get("/recruitments/alerts/settings", asPerson)
  return res.data.data
}

/** A radius outside the choices is 400 `data.code = invalid_radius`. */
export const updateTrialAlertSettingsApi = async (
  patch: TrialAlertSettingsPatch
): Promise<TrialAlertSettings> => {
  const res = await api.patch("/recruitments/alerts/settings", patch, asPerson)
  return res.data.data
}
