/**
 * Units: where kg, metres and seconds meet pounds, yards and miles. What this
 * pins: the display rounding (kg 2 dp, lb 1 dp, ".0" trimmed), thousands
 * separators, the km / mile switch-over, and that an input in lb or yards goes
 * back to the server's kg (2 dp) and whole metres.
 */

import { describe, expect, it } from "vitest"

import {
    distanceInputToMetres,
    distanceInputUnit,
    distanceToInput,
    formatDistance,
    formatNumber,
    formatWeight,
    weightInputToKg,
    weightToDisplay,
} from "./units"

describe("formatNumber", () => {
    it("thousands separators, at most 2 places, zeros trimmed", () => {
        expect(formatNumber(1234.5)).toBe("1,234.5")
        expect(formatNumber(1234.567)).toBe("1,234.57")
        expect(formatNumber(40)).toBe("40")
        expect(formatNumber(1_200_000)).toBe("1,200,000")
    })

    it("takes its own number of places", () => {
        expect(formatNumber(2.46, 1)).toBe("2.5")
        expect(formatNumber(874.6, 0)).toBe("875")
    })
})

describe("weight", () => {
    it("kg is shown to 2 dp, lb to 1 dp", () => {
        expect(weightToDisplay(62.5, "kg")).toBe(62.5)
        expect(weightToDisplay(62.456, "kg")).toBe(62.46)
        expect(weightToDisplay(62.5, "lb")).toBe(137.8)
        expect(weightToDisplay(0.45359237, "lb")).toBe(1)
    })

    it("formats with the unit and trims a trailing .0", () => {
        expect(formatWeight(62.5, "kg")).toBe("62.5 kg")
        expect(formatWeight(40, "kg")).toBe("40 kg")
        expect(formatWeight(62.5, "lb")).toBe("137.8 lb")
        expect(formatWeight(4.5359237, "lb")).toBe("10 lb")
        expect(formatWeight(4200, "kg")).toBe("4,200 kg")
    })

    it("an lb input goes back to kg at 2 dp; a kg input stays", () => {
        expect(weightInputToKg(100, "lb")).toBe(45.36)
        expect(weightInputToKg(137.8, "lb")).toBe(62.51)
        expect(weightInputToKg(62.5, "kg")).toBe(62.5)
    })
})

describe("distance", () => {
    it("metric: metres under 1 km, km from 1000 m", () => {
        expect(formatDistance(800, "metric")).toBe("800 m")
        expect(formatDistance(999, "metric")).toBe("999 m")
        expect(formatDistance(1000, "metric")).toBe("1 km")
        expect(formatDistance(2400, "metric")).toBe("2.4 km")
        expect(formatDistance(5250, "metric")).toBe("5.25 km")
    })

    it("imperial: yards under a mile, miles to 2 dp from one", () => {
        expect(formatDistance(800, "imperial")).toBe("875 yd")
        expect(formatDistance(1609.344, "imperial")).toBe("1 mi")
        expect(formatDistance(2400, "imperial")).toBe("1.49 mi")
        expect(formatDistance(1500, "imperial")).toBe("1,640 yd")
    })

    it("the input unit, and the number an input shows", () => {
        expect(distanceInputUnit("metric")).toBe("m")
        expect(distanceInputUnit("imperial")).toBe("yd")
        expect(distanceToInput(800, "imperial")).toBe(875)
        expect(distanceToInput(20.4, "metric")).toBe(20)
    })

    it("an input goes back to whole metres", () => {
        expect(distanceInputToMetres(875, "imperial")).toBe(800)
        expect(distanceInputToMetres(100, "imperial")).toBe(91)
        expect(distanceInputToMetres(12.6, "metric")).toBe(13)
    })
})
