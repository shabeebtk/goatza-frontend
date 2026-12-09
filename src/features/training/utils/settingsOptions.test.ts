/**
 * The choices the settings screen and setup share. What this pins: Monday-0
 * weekdays (the server's numbering), the half-hour reminder grid with an
 * off-grid saved time joining it in order, and the sport-aware picks (primary
 * sport, a ball preselected for a sport that has one). formatReminderDays is
 * covered elsewhere.
 */

import { describe, expect, it } from "vitest"

import { catalogSchema } from "../types"
import {
    coversAny,
    defaultEquipmentFor,
    formatReminderTime,
    playerSportIds,
    primarySportId,
    reminderTimeOptions,
    REST_CHOICES,
    WEEKDAYS,
} from "./settingsOptions"

const catalogWith = (sports: unknown[], equipment: unknown[] = []) =>
    catalogSchema.parse({ sports, equipment, limits: { routines: {}, history_days: null }, pro: {} })

describe("constants", () => {
    it("rest choices and Monday-first weekdays", () => {
        expect([...REST_CHOICES]).toEqual([30, 45, 60, 90, 120, 180])
        expect(WEEKDAYS[0]).toEqual({ value: 0, short: "Mon", label: "Monday" })
        expect(WEEKDAYS[6]).toEqual({ value: 6, short: "Sun", label: "Sunday" })
        expect(WEEKDAYS.map((day) => day.value)).toEqual([0, 1, 2, 3, 4, 5, 6])
    })
})

describe("reminder times", () => {
    it("formats in the given locale", () => {
        expect(formatReminderTime("18:00", "en-US")).toMatch(/^6:00\sPM$/)
        expect(formatReminderTime("18:00", "en-GB")).toBe("18:00")
        expect(formatReminderTime("07:30", "en-GB")).toBe("7:30")
    })

    it("half-hour slots from 05:00 to 23:30", () => {
        const options = reminderTimeOptions(null, "en-GB")
        expect(options).toHaveLength(38)
        expect(options[0]).toEqual({ value: "05:00", label: "5:00" })
        expect(options[options.length - 1].value).toBe("23:30")
    })

    it("an off-grid saved time joins the list in order; a grid one or junk does not", () => {
        const values = reminderTimeOptions("07:15", "en-GB").map((option) => option.value)
        expect(values).toHaveLength(39)
        expect(values.slice(4, 7)).toEqual(["07:00", "07:15", "07:30"])
        expect(reminderTimeOptions("06:00", "en-GB")).toHaveLength(38)
        expect(reminderTimeOptions("7pm", "en-GB")).toHaveLength(38)
    })
})

describe("sport-aware picks", () => {
    const catalog = catalogWith(
        [
            { id: "cricket", name: "Cricket" },
            { id: "football", name: "Football", is_primary: true },
        ],
        [
            { key: "ball", name: "Ball", sport_ids: ["football"] },
            { key: "cones", name: "Cones" },
        ]
    )

    it("coversAny: any of the player's sports, or every sport", () => {
        expect(coversAny({ sport_ids: ["football"] }, ["cricket", "football"])).toBe(true)
        expect(coversAny({ sport_ids: ["football"] }, ["cricket"])).toBe(false)
        expect(coversAny({ sport_ids: [] }, ["cricket"])).toBe(true)
        expect(coversAny({ sport_ids: ["football"] }, [])).toBe(true)
    })

    it("playerSportIds and primarySportId", () => {
        expect(playerSportIds(catalog)).toEqual(["cricket", "football"])
        expect(primarySportId(catalog)).toBe("football")
        expect(primarySportId(catalogWith([{ id: "cricket", name: "Cricket" }]))).toBe("cricket")
        expect(primarySportId(catalogWith([]))).toBeNull()
        expect(playerSportIds(undefined)).toEqual([])
    })

    it("a ball is preselected only when it covers the primary sport", () => {
        expect(defaultEquipmentFor(catalog)).toEqual(["ball"])
        const cricketOnly = catalogWith(
            [{ id: "cricket", name: "Cricket", is_primary: true }],
            [{ key: "ball", name: "Ball", sport_ids: ["football"] }]
        )
        expect(defaultEquipmentFor(cricketOnly)).toEqual([])
        expect(defaultEquipmentFor(catalogWith([]))).toEqual([])
        expect(defaultEquipmentFor(undefined)).toEqual([])
    })
})
