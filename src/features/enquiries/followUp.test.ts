/**
 * Follow-up reminders on the device's clock: the quick picks, the range the
 * server accepts, the labels, and the inbox row's chip.
 */

import { describe, expect, it } from "vitest"

import {
  customReminderAt,
  dayValue,
  inReminderRange,
  lastReminderDay,
  quickReminders,
  reminderChip,
  reminderLabel,
} from "./followUp"

// Thu 3 Dec 2026, device time.
const morning = new Date(2026, 11, 3, 9, 15)
const night = new Date(2026, 11, 3, 19, 40)

describe("quickReminders", () => {
  it("offers Later today 6 pm while it is still ahead, then the three days at 10 am", () => {
    const options = quickReminders(morning)
    expect(options.map((option) => option.label)).toEqual([
      "Later today, 6 pm",
      "Tomorrow, 10 am",
      "In 3 days, 10 am",
      "Next week, 10 am",
    ])
    expect(options.map((option) => option.at.getTime())).toEqual([
      new Date(2026, 11, 3, 18).getTime(),
      new Date(2026, 11, 4, 10).getTime(),
      new Date(2026, 11, 6, 10).getTime(),
      new Date(2026, 11, 10, 10).getTime(),
    ])
    expect(options[0].hint).toBe("")
    expect(options[1].hint).toBe("Fri 4 Dec")
  })

  it("leaves Later today out once 6 pm has gone", () => {
    expect(quickReminders(night).map((option) => option.key)).toEqual(["tomorrow", "in_3_days", "next_week"])
  })

  it("leaves it out a minute before 6 pm too: the server wants more than a minute", () => {
    expect(quickReminders(new Date(2026, 11, 3, 17, 59, 30)).map((option) => option.key)).not.toContain(
      "later_today"
    )
  })
})

describe("The range the server accepts", () => {
  it("is more than a minute and at most 90 days ahead", () => {
    const now = morning.getTime()
    expect(inReminderRange(new Date(now + 30_000), morning)).toBe(false)
    expect(inReminderRange(new Date(now + 2 * 60_000), morning)).toBe(true)
    expect(inReminderRange(new Date(now + 90 * 86_400_000), morning)).toBe(true)
    expect(inReminderRange(new Date(now + 90 * 86_400_000 + 60_000), morning)).toBe(false)
    expect(inReminderRange(new Date(now - 60_000), morning)).toBe(false)
    expect(inReminderRange(new Date("nope"), morning)).toBe(false)
  })

  it("bounds the date field from today to the 90th day", () => {
    expect(dayValue(morning)).toBe("2026-12-03")
    expect(lastReminderDay(morning)).toBe("2027-03-03")
  })

  it("reads a custom date and time on the device's clock", () => {
    expect(customReminderAt("2026-12-05", "09:30")?.getTime()).toBe(new Date(2026, 11, 5, 9, 30).getTime())
    expect(customReminderAt("", "09:30")).toBeNull()
    expect(customReminderAt("2026-12-05", "")).toBeNull()
  })
})

describe("Labels", () => {
  it("says the day and the time: Fri 4 Dec, 10:00 am", () => {
    expect(reminderLabel(new Date(2026, 11, 4, 10).toISOString(), morning)).toBe("Fri 4 Dec, 10:00 am")
    expect(reminderLabel(new Date(2027, 0, 8, 18, 30).toISOString(), morning)).toBe("Fri 8 Jan 2027, 6:30 pm")
    expect(reminderLabel(null, morning)).toBe("")
  })
})

describe("The inbox row's chip", () => {
  it("says Due while the server says it is due", () => {
    const at = new Date(2026, 11, 3, 8).toISOString()
    expect(reminderChip({ follow_up_at: at, follow_up_due: true }, morning)).toEqual({
      due: true,
      label: "Due",
      full: "Thu 3 Dec, 8:00 am",
    })
  })

  it("is the short date of one still ahead: a time today, Tomorrow, or the day", () => {
    const chip = (at: Date) => reminderChip({ follow_up_at: at.toISOString(), follow_up_due: false }, morning)?.label
    expect(chip(new Date(2026, 11, 3, 18))).toBe("6:00 pm")
    expect(chip(new Date(2026, 11, 4, 10))).toBe("Tomorrow")
    expect(chip(new Date(2026, 11, 10, 10))).toBe("10 Dec")
  })

  it("is nothing without a reminder, or for one already sent", () => {
    expect(reminderChip({ follow_up_at: null, follow_up_due: false }, morning)).toBeNull()
    expect(reminderChip({}, morning)).toBeNull()
    const past = new Date(2026, 11, 2, 10).toISOString()
    expect(reminderChip({ follow_up_at: past, follow_up_due: false }, morning)).toBeNull()
  })
})
