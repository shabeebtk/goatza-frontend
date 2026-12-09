/** The inbox cards' words: durations, "2h ago", the used status. */

import { describe, expect, it } from "vitest"

import { formatDuration, timeAgo, usedForText } from "./format"

describe("formatDuration", () => {
    it("reads m:ss, and h:mm:ss past an hour", () => {
        expect(formatDuration(42)).toBe("0:42")
        expect(formatDuration(725)).toBe("12:05")
        expect(formatDuration(3723)).toBe("1:02:03")
        expect(formatDuration(41.6)).toBe("0:42")
    })

    it("is empty for an unknown length", () => {
        expect(formatDuration(null)).toBe("")
        expect(formatDuration(0)).toBe("")
        expect(formatDuration(Number.NaN)).toBe("")
    })
})

describe("timeAgo", () => {
    const now = Date.parse("2026-12-09T10:00:00Z")

    it("counts minutes, hours and days", () => {
        expect(timeAgo("2026-12-09T09:59:30Z", now)).toBe("just now")
        expect(timeAgo("2026-12-09T09:55:00Z", now)).toBe("5m ago")
        expect(timeAgo("2026-12-09T08:00:00Z", now)).toBe("2h ago")
        expect(timeAgo("2026-12-06T10:00:00Z", now)).toBe("3d ago")
    })

    it("is a date from a week on, and empty when unknown", () => {
        expect(timeAgo("2026-12-01T10:00:00Z", now)).toBe("1 Dec")
        expect(timeAgo(null, now)).toBe("")
        expect(timeAgo("not a date", now)).toBe("")
    })
})

describe("usedForText", () => {
    it("names what used it", () => {
        expect(usedForText("U17 trials · Kochi")).toBe("Used for U17 trials · Kochi")
        expect(usedForText("  ")).toBe("Used")
        expect(usedForText(null)).toBe("Used")
    })
})
