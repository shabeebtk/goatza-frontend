"use client"

/**
 * The player's units and today's date in their training zone, for any
 * training screen. Settings are read only once the player has set up (the
 * home says so, and never creates a row); before that it is kg, metric and
 * the phone's zone.
 */

import { DEFAULT_UNITS, type TrainingSettings, type Units } from "../types"
import { todayIn, trainingTimeZone } from "../utils/localDate"
import { useTrainingHome, useTrainingSettings } from "./useTraining"

export function useTrainingUnits(): {
    units: Units
    timeZone: string
    today: string
    settings: TrainingSettings | undefined
} {
    const { data: home } = useTrainingHome()
    const { data: settings } = useTrainingSettings({ enabled: Boolean(home?.onboarded) })
    const timeZone = trainingTimeZone(settings)
    return {
        units: settings
            ? { units_weight: settings.units_weight, units_distance: settings.units_distance }
            : DEFAULT_UNITS,
        timeZone,
        today: todayIn(timeZone),
        settings,
    }
}
