/**
 * Number fields as the player types them: in their units, checked against the
 * catalog's ranges (measures[].fields: min, max, decimals, all in kg, metres
 * and seconds). Shared by the routine builder and the live set table.
 */

import type { Catalog, MeasureField, SetField, Units } from "../types"
import { DEFAULT_UNITS } from "../types"
import {
    distanceInputToMetres,
    distanceInputUnit,
    distanceToInput,
    formatNumber,
    weightInputToKg,
    weightToDisplay,
} from "./units"

export type FieldRules = Partial<Record<SetField, MeasureField>>

/** The measure's fields (required and optional) by key. */
export const measureFields = (catalog: Catalog | undefined, measureKey: string): FieldRules => {
    const measure = catalog?.measures.find((row) => row.key === measureKey)
    const rules: FieldRules = {}
    for (const field of [...(measure?.fields ?? []), ...(measure?.optional_fields ?? [])]) {
        rules[field.key as SetField] = field
    }
    return rules
}

/** The required target keys of a measure, from the catalog. */
export const requiredTargets = (catalog: Catalog | undefined, measureKey: string): string[] =>
    (catalog?.measures.find((row) => row.key === measureKey)?.targets ?? [])
        .filter((target) => target.required)
        .map((target) => target.key)

export const fieldUnit = (field: SetField, units: Units = DEFAULT_UNITS): string => {
    if (field === "weight_kg") return units.units_weight
    if (field === "distance_m") return distanceInputUnit(units.units_distance)
    if (field === "seconds") return "s"
    return ""
}

/** A converted unit always allows decimals; otherwise the catalog says. */
export const fieldDecimals = (field: SetField, rule: MeasureField | undefined, units: Units = DEFAULT_UNITS): number => {
    if (field === "weight_kg" && units.units_weight === "lb") return 1
    if (field === "distance_m" && units.units_distance === "imperial") return 1
    return rule?.decimals ?? (field === "weight_kg" || field === "seconds" ? 2 : 0)
}

export const fieldInputMode = (field: SetField, rule: MeasureField | undefined, units: Units = DEFAULT_UNITS) =>
    fieldDecimals(field, rule, units) > 0 ? ("decimal" as const) : ("numeric" as const)

const round = (value: number, decimals: number) => {
    const factor = 10 ** decimals
    return Math.round(value * factor) / factor
}

/** Stored value → the text in the box ("" for none). */
export const toInputText = (field: SetField, value: number | null | undefined, units: Units = DEFAULT_UNITS): string => {
    if (value == null || !Number.isFinite(value)) return ""
    if (field === "weight_kg") return String(round(weightToDisplay(value, units.units_weight), 2))
    if (field === "distance_m") return String(round(distanceToInput(value, units.units_distance), 1))
    return String(round(value, 2))
}

/**
 * The text in the box → the stored value. "" is null; text that isn't a
 * number is NaN (the caller says "Enter a number").
 */
export const fromInputText = (field: SetField, text: string, units: Units = DEFAULT_UNITS): number | null => {
    const cleaned = text.trim().replace(",", ".")
    if (!cleaned) return null
    const value = Number(cleaned)
    if (!Number.isFinite(value)) return Number.NaN
    if (field === "weight_kg") return round(weightInputToKg(value, units.units_weight), 2)
    if (field === "distance_m") return round(distanceInputToMetres(value, units.units_distance), 2)
    return value
}

/** The sentence for a value out of the catalog's range, or null. */
export const fieldError = (
    field: SetField,
    value: number | null,
    rule: MeasureField | undefined,
    units: Units = DEFAULT_UNITS,
    required = false
): string | null => {
    if (value == null) return required ? "Required" : null
    if (Number.isNaN(value)) return "Enter a number"
    if (value < 0) return "Can't be negative"
    const decimals = rule?.decimals ?? 2
    if (decimals === 0 && !Number.isInteger(value) && field !== "weight_kg" && field !== "distance_m") {
        return "Whole numbers only"
    }
    const unit = fieldUnit(field, units)
    const show = (n: number) => {
        const shown =
            field === "weight_kg"
                ? weightToDisplay(n, units.units_weight)
                : field === "distance_m"
                  ? distanceToInput(n, units.units_distance)
                  : n
        return `${formatNumber(shown, 1)}${unit ? ` ${unit}` : ""}`
    }
    if (rule?.min != null && value < rule.min) return `At least ${show(rule.min)}`
    if (rule?.max != null && value > rule.max) return `At most ${show(rule.max)}`
    return null
}
