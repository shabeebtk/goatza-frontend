/**
 * Calendar days in the player's training time zone. What this pins: the day
 * is the zone's, not UTC's (late evening UTC is already tomorrow in India),
 * the zone falls back settings → phone → Asia/Kolkata, a wall-clock time maps
 * to the right instant including both London DST edges (a time that does not
 * exist, a time that happens twice), and day arithmetic across months, years
 * and Monday-first weekdays.
 */

import { afterEach, describe, expect, it, vi } from "vitest"

import {
    addDays,
    daysBetween,
    deviceTimeZone,
    FALLBACK_TIME_ZONE,
    instantFromLocal,
    localDateIn,
    todayIn,
    trainingTimeZone,
    weekdayOf,
} from "./localDate"

afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
})

const londonClock = (instant: Date) =>
    new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/London",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).format(instant)

describe("localDateIn / todayIn", () => {
    it("late evening UTC is already tomorrow in India", () => {
        const instant = new Date("2026-12-06T19:00:00Z")
        expect(localDateIn("Asia/Kolkata", instant)).toBe("2026-12-07")
        expect(localDateIn("UTC", instant)).toBe("2026-12-06")
        expect(localDateIn("America/Los_Angeles", instant)).toBe("2026-12-06")
    })

    it("takes a timestamp too", () => {
        expect(localDateIn("Asia/Kolkata", Date.parse("2026-12-06T18:29:00Z"))).toBe("2026-12-06")
        expect(localDateIn("Asia/Kolkata", Date.parse("2026-12-06T18:30:00Z"))).toBe("2026-12-07")
    })

    it("todayIn reads the clock", () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-06T19:00:00Z"))
        expect(todayIn("Asia/Kolkata")).toBe("2026-12-07")
        expect(todayIn("Europe/London")).toBe("2026-12-06")
    })
})

describe("trainingTimeZone", () => {
    it("the settings' zone when it is a real one", () => {
        expect(trainingTimeZone({ timezone: "Europe/London" })).toBe("Europe/London")
    })

    it("falls back to the phone's zone for a missing or broken one", () => {
        vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
            timeZone: "America/New_York",
        } as Intl.ResolvedDateTimeFormatOptions)
        expect(deviceTimeZone()).toBe("America/New_York")
        expect(trainingTimeZone({ timezone: "Not/AZone" })).toBe("America/New_York")
        expect(trainingTimeZone({ timezone: null })).toBe("America/New_York")
        expect(trainingTimeZone(null)).toBe("America/New_York")
        expect(trainingTimeZone()).toBe("America/New_York")
    })

    it("then to Asia/Kolkata when the phone has no zone", () => {
        vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
            timeZone: "",
        } as Intl.ResolvedDateTimeFormatOptions)
        expect(deviceTimeZone()).toBeNull()
        expect(trainingTimeZone({ timezone: "" })).toBe("Asia/Kolkata")
        expect(FALLBACK_TIME_ZONE).toBe("Asia/Kolkata")
    })
})

describe("instantFromLocal", () => {
    it("IST is UTC+5:30, across midnight too", () => {
        expect(instantFromLocal("2026-12-07", "06:30", "Asia/Kolkata").toISOString()).toBe("2026-12-07T01:00:00.000Z")
        expect(instantFromLocal("2026-12-07", "00:30", "Asia/Kolkata").toISOString()).toBe("2026-12-06T19:00:00.000Z")
    })

    it("London in winter and in summer", () => {
        expect(instantFromLocal("2026-01-15", "12:00", "Europe/London").toISOString()).toBe("2026-01-15T12:00:00.000Z")
        expect(instantFromLocal("2026-07-01", "12:00", "Europe/London").toISOString()).toBe("2026-07-01T11:00:00.000Z")
    })

    it("a missing time reads as midnight", () => {
        expect(instantFromLocal("2026-12-07", "", "UTC").toISOString()).toBe("2026-12-07T00:00:00.000Z")
    })

    it("London spring forward: 01:30 on 29 Mar 2026 does not exist, still a sane instant on that day", () => {
        const instant = instantFromLocal("2026-03-29", "01:30", "Europe/London")
        expect(Number.isNaN(instant.getTime())).toBe(false)
        // Somewhere in the gap's neighbourhood: 00:30Z (01:30 GMT) … 01:30Z (02:30 BST).
        expect(instant.getTime()).toBeGreaterThanOrEqual(Date.parse("2026-03-29T00:30:00Z"))
        expect(instant.getTime()).toBeLessThanOrEqual(Date.parse("2026-03-29T01:30:00Z"))
        expect(localDateIn("Europe/London", instant)).toBe("2026-03-29")
    })

    it("London fall back: 01:30 on 25 Oct 2026 happens twice, one of the two is returned", () => {
        const instant = instantFromLocal("2026-10-25", "01:30", "Europe/London")
        expect(["2026-10-25T00:30:00.000Z", "2026-10-25T01:30:00.000Z"]).toContain(instant.toISOString())
        expect(londonClock(instant)).toBe("01:30")
        expect(localDateIn("Europe/London", instant)).toBe("2026-10-25")
    })

    it("times either side of the edges are exact", () => {
        expect(instantFromLocal("2026-03-29", "03:00", "Europe/London").toISOString()).toBe("2026-03-29T02:00:00.000Z")
        expect(instantFromLocal("2026-10-25", "03:00", "Europe/London").toISOString()).toBe("2026-10-25T03:00:00.000Z")
    })
})

describe("day arithmetic", () => {
    it("addDays across months, years and leap days", () => {
        expect(addDays("2026-01-31", 1)).toBe("2026-02-01")
        expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
        expect(addDays("2026-03-01", -1)).toBe("2026-02-28")
        expect(addDays("2028-02-28", 1)).toBe("2028-02-29")
        expect(addDays("2026-03-28", 2)).toBe("2026-03-30")
        expect(addDays("2026-12-06", 0)).toBe("2026-12-06")
    })

    it("daysBetween is b − a", () => {
        expect(daysBetween("2026-12-01", "2026-12-07")).toBe(6)
        expect(daysBetween("2026-12-07", "2026-12-01")).toBe(-6)
        expect(daysBetween("2025-12-31", "2026-01-01")).toBe(1)
        expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2)
    })

    it("weekdayOf: Monday is 0, Sunday is 6", () => {
        expect(weekdayOf("2026-12-07")).toBe(0)
        expect(weekdayOf("2026-12-05")).toBe(5)
        expect(weekdayOf("2026-12-06")).toBe(6)
        expect(weekdayOf("2027-01-01")).toBe(4)
    })
})
