/**
 * Words for catalog keys. What this pins: a key the catalog has shows its
 * label, and a key it doesn't (or no catalog yet) shows itself, tidied,
 * rather than nothing.
 */

import { describe, expect, it } from "vitest"

import { catalogSchema } from "../types"
import {
    categoryOf,
    equipmentLabel,
    levelLabel,
    MEASURE_EXAMPLES,
    measureLabel,
    spaceLabel,
} from "./catalogLabels"

const catalog = catalogSchema.parse({
    measures: [{ key: "reps", label: "Reps only", fields: [] }],
    levels: [{ key: "beginner", label: "Beginner" }],
    spaces: [{ key: "small", label: "Small space" }],
    equipment: [{ key: "ball", name: "Football" }],
    categories: [{ key: "ball_mastery", name: "Ball mastery", icon: "mdi:soccer" }],
    limits: { routines: {}, history_days: null },
    pro: {},
})

describe("catalog labels", () => {
    it("reads the catalog's own words", () => {
        expect(measureLabel(catalog, "reps")).toBe("Reps only")
        expect(levelLabel(catalog, "beginner")).toBe("Beginner")
        expect(spaceLabel(catalog, "small")).toBe("Small space")
        expect(equipmentLabel(catalog, "ball")).toBe("Football")
    })

    it("an unknown key shows itself, tidied", () => {
        expect(measureLabel(catalog, "time_to_complete")).toBe("Time to complete")
        expect(levelLabel(catalog, "elite")).toBe("Elite")
        expect(spaceLabel(undefined, "full_pitch")).toBe("Full pitch")
        expect(equipmentLabel(undefined, "agility_ladder")).toBe("Agility ladder")
        expect(measureLabel(catalog, "")).toBe("")
    })

    it("categoryOf finds the row, or null", () => {
        expect(categoryOf(catalog, "ball_mastery")?.icon).toBe("mdi:soccer")
        expect(categoryOf(catalog, "nope")).toBeNull()
        expect(categoryOf(undefined, "ball_mastery")).toBeNull()
    })

    it("has an example for every known measure", () => {
        expect(Object.keys(MEASURE_EXAMPLES)).toHaveLength(10)
        expect(MEASURE_EXAMPLES.weight_reps).toBe("40 kg × 8")
    })
})
