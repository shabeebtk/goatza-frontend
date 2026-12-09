/**
 * The words Stage 3 added: a day with its weekday, a start time on the
 * session's own clock (never the phone's), the month a player started, and
 * the reminder days on the notifications page.
 */

import { describe, expect, it } from "vitest"

import { formatMonthShort, formatTimeIn, formatWeekdayDay } from "./format"
import { formatReminderDays } from "./settingsOptions"

describe("formatWeekdayDay", () => {
    it("leaves the year out this year", () => {
        expect(formatWeekdayDay("2026-12-06", "2026-12-10")).toBe("Sun 6 Dec")
    })

    it("says the year for another year", () => {
        expect(formatWeekdayDay("2025-03-12", "2026-12-10")).toBe("Wed 12 Mar 2025")
    })
})

describe("formatTimeIn", () => {
    it("reads the instant on the session's clock", () => {
        // 13:00 UTC is 6:30 pm in India and 1:00 pm in London (winter).
        expect(formatTimeIn("2026-12-06T13:00:00Z", "Asia/Kolkata")).toBe("6:30 pm")
        expect(formatTimeIn("2026-12-06T13:00:00Z", "Europe/London")).toBe("1:00 pm")
    })

    it("follows summer time", () => {
        expect(formatTimeIn("2026-07-06T13:00:00Z", "Europe/London")).toBe("2:00 pm")
    })

    it("says midnight as 12", () => {
        expect(formatTimeIn("2026-12-06T18:30:00Z", "Asia/Kolkata")).toBe("12:00 am")
    })

    it("is empty for a broken time or zone", () => {
        expect(formatTimeIn("not a time", "Asia/Kolkata")).toBe("")
        expect(formatTimeIn("2026-12-06T13:00:00Z", "Not/AZone")).toBe("")
    })
})

describe("formatMonthShort", () => {
    it("names the month", () => {
        expect(formatMonthShort("2026-03-14")).toBe("Mar 2026")
        expect(formatMonthShort("2025-12")).toBe("Dec 2025")
    })
})

describe("formatReminderDays", () => {
    it.each([
        [[0, 1, 2, 3, 4, 5, 6], "Every day"],
        [[4, 3, 2, 1, 0], "Weekdays"],
        [[5, 6], "Weekends"],
        [[0, 2, 4], "Mon, Wed, Fri"],
        [[6, 0, 0], "Mon, Sun"],
        [[], "No days"],
    ])("%j → %s", (days, expected) => {
        expect(formatReminderDays(days)).toBe(expected)
    })
})
