/**
 * Units: the only place kg, metres and seconds meet pounds, yards and miles.
 *
 * Values are ALWAYS stored and sent in kg, metres and seconds. The player's
 * settings (`units_weight` kg|lb, `units_distance` metric|imperial) only
 * change what is shown and what an input means:
 *
 * - weight: 1 lb = 0.45359237 kg. lb is shown to 1 dp with ".0" trimmed; an
 *   lb input goes back to kg at 2 dp (what the server keeps).
 * - distance: metric "800 m", "2.4 km" from 1000 m; imperial yards under a
 *   mile, miles to 2 dp from one. An input goes back to whole metres.
 */

import type { Units } from "../types"

export const KG_PER_LB = 0.45359237
export const METRES_PER_YARD = 0.9144
export const METRES_PER_MILE = 1609.344

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

/** "1,234.5": thousands separators, at most `decimals` places, zeros trimmed. */
export const formatNumber = (value: number, decimals = 2): string =>
    decimals === 2
        ? numberFormat.format(value)
        : new Intl.NumberFormat("en-US", { maximumFractionDigits: decimals }).format(value)

const round = (value: number, decimals: number) => {
    const factor = 10 ** decimals
    return Math.round((value + Number.EPSILON) * factor) / factor
}

// ── Weight ────────────────────────────────────────────────────

export type WeightUnit = Units["units_weight"]

/** kg → the number shown in the player's unit (kg to 2 dp, lb to 1 dp). */
export const weightToDisplay = (kg: number, unit: WeightUnit): number =>
    unit === "lb" ? round(kg / KG_PER_LB, 1) : round(kg, 2)

/** "62.5 kg", "137.8 lb", "40 kg". */
export const formatWeight = (kg: number, unit: WeightUnit): string =>
    `${formatNumber(weightToDisplay(kg, unit), unit === "lb" ? 1 : 2)} ${unit}`

/** What the player typed, in their unit, → kg at 2 dp. */
export const weightInputToKg = (value: number, unit: WeightUnit): number =>
    unit === "lb" ? round(value * KG_PER_LB, 2) : round(value, 2)

// ── Distance ──────────────────────────────────────────────────

export type DistanceUnit = Units["units_distance"]

/** "800 m", "2.4 km"; imperial "875 yd", "1.49 mi". */
export const formatDistance = (metres: number, unit: DistanceUnit): string => {
    if (unit === "imperial") {
        if (metres < METRES_PER_MILE) {
            return `${formatNumber(Math.round(metres / METRES_PER_YARD), 0)} yd`
        }
        return `${formatNumber(round(metres / METRES_PER_MILE, 2), 2)} mi`
    }
    if (metres < 1000) return `${formatNumber(Math.round(metres), 0)} m`
    return `${formatNumber(round(metres / 1000, 2), 2)} km`
}

/** The unit a distance input is typed in: metres, or yards. */
export const distanceInputUnit = (unit: DistanceUnit): "m" | "yd" =>
    unit === "imperial" ? "yd" : "m"

/** metres → the number a distance input shows. */
export const distanceToInput = (metres: number, unit: DistanceUnit): number =>
    unit === "imperial" ? Math.round(metres / METRES_PER_YARD) : Math.round(metres)

/** What the player typed (metres or yards) → whole metres. */
export const distanceInputToMetres = (value: number, unit: DistanceUnit): number =>
    unit === "imperial" ? Math.round(value * METRES_PER_YARD) : Math.round(value)
