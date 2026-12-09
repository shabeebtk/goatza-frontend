/**
 * Number fields as the player types them. What this pins: stored kg / metres
 * shown in the player's units, typed text read back ("" is null, junk is NaN,
 * a decimal comma works), and the range sentences, which name the catalog's
 * min / max in the player's own units rather than the server's.
 */

import { describe, expect, it } from "vitest"

import { catalogSchema, type MeasureField, type Units } from "../types"
import {
    fieldDecimals,
    fieldError,
    fieldInputMode,
    fieldUnit,
    fromInputText,
    measureFields,
    requiredTargets,
    toInputText,
} from "./fieldInput"

const IMPERIAL: Units = { units_weight: "lb", units_distance: "imperial" }

const rule = (overrides: Partial<MeasureField> = {}): MeasureField => ({
    key: "reps",
    label: "Reps",
    unit: "",
    decimals: 0,
    min: null,
    max: null,
    ...overrides,
})

const catalog = catalogSchema.parse({
    measures: [
        {
            key: "weight_reps",
            label: "Weight × reps",
            fields: [rule({ key: "weight_kg", label: "Weight", decimals: 2 }), rule()],
            optional_fields: [rule({ key: "seconds", label: "Time", decimals: 2 })],
            targets: [
                { key: "reps", required: true },
                { key: "weight_kg", required: false },
            ],
        },
    ],
    limits: { routines: {}, history_days: null },
    pro: {},
})

describe("toInputText", () => {
    it("nothing is an empty box", () => {
        expect(toInputText("reps", null)).toBe("")
        expect(toInputText("reps", undefined)).toBe("")
        expect(toInputText("reps", Number.NaN)).toBe("")
    })

    it("weight and distance in the player's units", () => {
        expect(toInputText("weight_kg", 62.5)).toBe("62.5")
        expect(toInputText("weight_kg", 62.5, IMPERIAL)).toBe("137.8")
        expect(toInputText("distance_m", 800)).toBe("800")
        expect(toInputText("distance_m", 800, IMPERIAL)).toBe("875")
    })

    it("other fields as they are, to 2 dp", () => {
        expect(toInputText("reps", 10)).toBe("10")
        expect(toInputText("seconds", 12.5)).toBe("12.5")
    })
})

describe("fromInputText", () => {
    it('"" is null, junk is NaN', () => {
        expect(fromInputText("reps", "")).toBeNull()
        expect(fromInputText("reps", "   ")).toBeNull()
        expect(Number.isNaN(fromInputText("reps", "abc"))).toBe(true)
    })

    it("takes a decimal comma", () => {
        expect(fromInputText("weight_kg", "62,")).toBe(62)
        expect(fromInputText("weight_kg", "62,5")).toBe(62.5)
        expect(fromInputText("seconds", " 3,12 ")).toBe(3.12)
    })

    it("lb and yards go back to kg and metres", () => {
        expect(fromInputText("weight_kg", "100", IMPERIAL)).toBe(45.36)
        expect(fromInputText("distance_m", "875", IMPERIAL)).toBe(800)
        expect(fromInputText("reps", "10", IMPERIAL)).toBe(10)
    })
})

describe("fieldError", () => {
    it("required, a number, not negative", () => {
        expect(fieldError("reps", null, rule(), undefined, true)).toBe("Required")
        expect(fieldError("reps", null, rule())).toBeNull()
        expect(fieldError("reps", Number.NaN, rule())).toBe("Enter a number")
        expect(fieldError("reps", -1, rule())).toBe("Can't be negative")
    })

    it("whole numbers when the catalog says 0 decimals, but never for converted weight or distance", () => {
        expect(fieldError("reps", 2.5, rule())).toBe("Whole numbers only")
        expect(fieldError("reps", 2.5, rule({ decimals: 1 }))).toBeNull()
        expect(fieldError("reps", 2.5, undefined)).toBeNull()
        expect(fieldError("weight_kg", 2.5, rule({ key: "weight_kg", decimals: 0 }))).toBeNull()
        expect(fieldError("distance_m", 91.44, rule({ key: "distance_m", decimals: 0 }))).toBeNull()
    })

    it("min and max are shown in the player's units", () => {
        const weight = rule({ key: "weight_kg", decimals: 2, min: 1, max: 200 })
        expect(fieldError("weight_kg", 250, weight)).toBe("At most 200 kg")
        expect(fieldError("weight_kg", 250, weight, IMPERIAL)).toBe("At most 440.9 lb")
        expect(fieldError("weight_kg", 0.5, weight)).toBe("At least 1 kg")

        const distance = rule({ key: "distance_m", max: 5000 })
        expect(fieldError("distance_m", 6000, distance, IMPERIAL)).toBe("At most 5,468 yd")
        expect(fieldError("distance_m", 6000, distance)).toBe("At most 5,000 m")

        expect(fieldError("seconds", 0.5, rule({ key: "seconds", decimals: 2, min: 1 }))).toBe("At least 1 s")
        expect(fieldError("reps", 0, rule({ min: 1 }))).toBe("At least 1")
        expect(fieldError("reps", 5, rule({ min: 1, max: 100 }))).toBeNull()
    })
})

describe("units, decimals and keyboards", () => {
    it("fieldUnit", () => {
        expect(fieldUnit("weight_kg")).toBe("kg")
        expect(fieldUnit("weight_kg", IMPERIAL)).toBe("lb")
        expect(fieldUnit("distance_m", IMPERIAL)).toBe("yd")
        expect(fieldUnit("distance_m")).toBe("m")
        expect(fieldUnit("seconds")).toBe("s")
        expect(fieldUnit("reps")).toBe("")
    })

    it("a converted unit always allows a decimal; otherwise the catalog decides", () => {
        expect(fieldDecimals("weight_kg", rule({ decimals: 0 }), IMPERIAL)).toBe(1)
        expect(fieldDecimals("distance_m", rule({ decimals: 0 }), IMPERIAL)).toBe(1)
        expect(fieldDecimals("reps", rule({ decimals: 0 }))).toBe(0)
        expect(fieldDecimals("weight_kg", undefined)).toBe(2)
        expect(fieldDecimals("seconds", undefined)).toBe(2)
        expect(fieldDecimals("reps", undefined)).toBe(0)
        expect(fieldInputMode("reps", rule())).toBe("numeric")
        expect(fieldInputMode("weight_kg", undefined)).toBe("decimal")
    })
})

describe("catalog lookups", () => {
    it("measureFields joins required and optional fields by key", () => {
        const fields = measureFields(catalog, "weight_reps")
        expect(Object.keys(fields).sort()).toEqual(["reps", "seconds", "weight_kg"])
        expect(fields.weight_kg?.decimals).toBe(2)
        expect(measureFields(catalog, "unknown")).toEqual({})
        expect(measureFields(undefined, "weight_reps")).toEqual({})
    })

    it("requiredTargets lists only the required ones", () => {
        expect(requiredTargets(catalog, "weight_reps")).toEqual(["reps"])
        expect(requiredTargets(undefined, "weight_reps")).toEqual([])
    })
})
