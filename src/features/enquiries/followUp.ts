/**
 * Follow-up reminders on an enquiry (Pro: "org.enquiry_tools"). Everything here
 * is on the DEVICE's clock and calendar: a time is picked and shown in the
 * phone's own zone and sent as an ISO instant (toISOString); the server stores
 * the instant and tells the member when it comes.
 *
 * The server's rule, mirrored so a bad pick never leaves the phone: more than a
 * minute ahead and at most 90 days ahead.
 */

import type { InboxItem } from "./types"

export const ENQUIRY_TOOLS_FEATURE = "org.enquiry_tools"

export const FOLLOW_UP_RANGE_MESSAGE = "Choose a time in the next 90 days."

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const MAX_AHEAD_DAYS = 90

/** At `hour`:00 on the day `days` after `now`'s day, device time. */
function atHour(now: Date, days: number, hour: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0, 0)
}

/** What the server accepts: more than a minute ahead, at most 90 days ahead. */
export function inReminderRange(at: Date, now = new Date()): boolean {
  const ms = at.getTime()
  if (Number.isNaN(ms)) return false
  return ms > now.getTime() + MINUTE && ms <= now.getTime() + MAX_AHEAD_DAYS * DAY
}

/** "YYYY-MM-DD" of a device day, for a date input's min / max / value. */
export function dayValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

/** The last day a reminder can be on, for the date input's max. */
export function lastReminderDay(now = new Date()): string {
  return dayValue(new Date(now.getTime() + MAX_AHEAD_DAYS * DAY))
}

/** A date input's "YYYY-MM-DD" and a time input's "HH:MM" as a device-time Date, or null. */
export function customReminderAt(day: string, time: string): Date | null {
  const dayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time)
  if (!dayMatch || !timeMatch) return null
  const at = new Date(
    Number(dayMatch[1]),
    Number(dayMatch[2]) - 1,
    Number(dayMatch[3]),
    Number(timeMatch[1]),
    Number(timeMatch[2]),
    0,
    0
  )
  return Number.isNaN(at.getTime()) ? null : at
}

export type QuickReminder = {
  key: "later_today" | "tomorrow" | "in_3_days" | "next_week"
  label: string
  /** The day it lands on, under the label ("Thu 4 Dec"); "" for today. */
  hint: string
  at: Date
}

/** "Thu 4 Dec", "Fri 8 Jan 2027": built from parts, so a year never adds a comma. */
function weekdayDay(date: Date, now: Date): string {
  const weekday = date.toLocaleDateString("en-GB", { weekday: "short" })
  const month = date.toLocaleDateString("en-GB", { month: "short" })
  const year = date.getFullYear() === now.getFullYear() ? "" : ` ${date.getFullYear()}`
  return `${weekday} ${date.getDate()} ${month}${year}`
}

/**
 * The quick picks: Later today 6 pm (only while that is still ahead),
 * Tomorrow 10 am, In 3 days 10 am, Next week 10 am.
 */
export function quickReminders(now = new Date()): QuickReminder[] {
  const options: QuickReminder[] = []
  const evening = atHour(now, 0, 18)
  if (inReminderRange(evening, now)) {
    options.push({ key: "later_today", label: "Later today, 6 pm", hint: "", at: evening })
  }
  const tomorrow = atHour(now, 1, 10)
  const inThree = atHour(now, 3, 10)
  const nextWeek = atHour(now, 7, 10)
  options.push(
    { key: "tomorrow", label: "Tomorrow, 10 am", hint: weekdayDay(tomorrow, now), at: tomorrow },
    { key: "in_3_days", label: "In 3 days, 10 am", hint: weekdayDay(inThree, now), at: inThree },
    { key: "next_week", label: "Next week, 10 am", hint: weekdayDay(nextWeek, now), at: nextWeek }
  )
  return options
}

/** "10:00 am" — lower case, as the rest of the copy writes it. */
function clock(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase()
}

/** "Thu 4 Dec, 10:00 am" (the year too when it isn't this one). "" for a bad value. */
export function reminderLabel(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return `${weekdayDay(date, now)}, ${clock(date)}`
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/**
 * The inbox row's bell chip, or null for none: "Due" while the reminder's time
 * has come (the server's follow_up_due), else the short date of one still
 * ahead ("6:00 pm" today, "Tomorrow", "4 Dec"). A reminder that has already
 * been sent shows nothing on the row.
 */
export function reminderChip(
  item: Pick<InboxItem, "follow_up_at" | "follow_up_due">,
  now = new Date()
): { due: boolean; label: string; full: string } | null {
  if (!item.follow_up_at) return null
  const date = new Date(item.follow_up_at)
  if (Number.isNaN(date.getTime())) return null
  const full = reminderLabel(item.follow_up_at, now)
  if (item.follow_up_due) return { due: true, label: "Due", full }
  if (date.getTime() <= now.getTime()) return null

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const label = sameDay(date, now)
    ? clock(date)
    : sameDay(date, tomorrow)
      ? "Tomorrow"
      : date.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
        })
  return { due: false, label, full }
}
