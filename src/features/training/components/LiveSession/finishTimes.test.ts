/**
 * The finish step's Start and End, pure. Pre-filled in the TRAINING zone with
 * the Start and Finish taps; untouched, the exact taps and the time the
 * session ran; changed, what the boxes say and end − start. Then the rules,
 * at their edges: the end after the start and at least a minute after, at
 * most 12 hours, the end not in the future (1 minute grace), the start at
 * most 2 days before now.
 */

import { describe, expect, it } from "vitest"

import {
  FINISH_LIMITS,
  FINISH_MESSAGES,
  earliestStartDate,
  prefillFinishTimes,
  resolveFinishTimes,
  type FinishTimes,
} from "./finishTimes"

const IST = "Asia/Kolkata"
// 00:29:43 to 01:00:00 on 7 December in India (6 December in UTC).
const STARTED = Date.parse("2026-12-06T18:59:43Z")
const FINISHED = Date.parse("2026-12-06T19:30:00Z")
/** 01:02 on 7 December in India. */
const NOW = FINISHED + 2 * 60_000

const initial = prefillFinishTimes(STARTED, FINISHED, IST)

const resolve = (changes: Partial<FinishTimes> = {}, { now = NOW, startedAt = STARTED, finishedAt = FINISHED } = {}) =>
  resolveFinishTimes({
    times: { ...initial, ...changes },
    initial,
    startedAt,
    finishedAt,
    timeZone: IST,
    now,
  })

describe("prefillFinishTimes", () => {
  it("is the two taps as a date and an HH:MM each, in the training zone", () => {
    expect(initial).toEqual({
      startDate: "2026-12-07",
      startTime: "00:29",
      endDate: "2026-12-07",
      endTime: "01:00",
    })
  })

  it("reads the same instants on another zone's clock", () => {
    expect(prefillFinishTimes(STARTED, FINISHED, "Europe/London")).toEqual({
      startDate: "2026-12-06",
      startTime: "18:59",
      endDate: "2026-12-06",
      endTime: "19:30",
    })
  })
})

describe("earliestStartDate", () => {
  it("is two days back, in the zone", () => {
    expect(earliestStartDate(IST, NOW)).toBe("2026-12-05")
    // 23:00 UTC on the 7th is already the 8th in India.
    expect(earliestStartDate(IST, Date.parse("2026-12-07T23:00:00Z"))).toBe("2026-12-06")
    expect(earliestStartDate("Europe/London", Date.parse("2026-12-07T23:00:00Z"))).toBe("2026-12-05")
  })
})

describe("resolveFinishTimes", () => {
  it("untouched: the exact taps, to the millisecond, and the time the session ran", () => {
    expect(resolve()).toEqual({
      startedAt: STARTED,
      endedAt: FINISHED,
      changed: false,
      durationSeconds: 1817,
      errors: { start: null, end: null },
      valid: true,
    })
  })

  it("changed: a changed field is read from its boxes, the other keeps its exact instant", () => {
    const moved = resolve({ startTime: "00:40" })
    expect(moved.changed).toBe(true)
    expect(moved.startedAt).toBe(Date.parse("2026-12-06T19:10:00Z"))
    expect(moved.endedAt).toBe(FINISHED)
    expect(moved.durationSeconds).toBe(20 * 60)
    expect(moved.valid).toBe(true)

    const ended = resolve({ endTime: "00:50" })
    expect(ended.startedAt).toBe(STARTED)
    expect(ended.endedAt).toBe(Date.parse("2026-12-06T19:20:00Z"))
    expect(ended.durationSeconds).toBe(20 * 60 + 17)
  })

  it("changing a box and putting it back is untouched again", () => {
    expect(resolve({ startTime: initial.startTime }).changed).toBe(false)
  })

  it("takes a time with seconds, as a native input may give it, to the minute", () => {
    expect(resolve({ startTime: "00:40:30" }).startedAt).toBe(Date.parse("2026-12-06T19:10:00Z"))
  })

  it.each([
    ["a cleared start date", { startDate: "" }, "start"],
    ["a cleared start time", { startTime: "" }, "start"],
    ["a cleared end date", { endDate: "" }, "end"],
    ["a cleared end time", { endTime: "" }, "end"],
    ["a time that isn't one", { endTime: "25:00" }, "end"],
  ] as const)("%s is missing, with no duration", (_, changes, field) => {
    const resolved = resolve(changes)
    expect(resolved.errors[field]).toBe(FINISH_MESSAGES.missing)
    expect(resolved.valid).toBe(false)
    expect(resolved.durationSeconds).toBe(0)
  })

  it("refuses an end in the future, past a minute's grace", () => {
    // Now is 01:02: an end of 01:03 is inside the grace, 01:04 is not.
    expect(resolve({ endTime: "01:03" }).errors.end).toBeNull()
    expect(resolve({ endTime: "01:04" }).errors.end).toBe(FINISH_MESSAGES.endInFuture)
    expect(resolve({ endDate: "2026-12-08" }).errors.end).toBe(FINISH_MESSAGES.endInFuture)
  })

  it("refuses an end at or before the start", () => {
    expect(resolve({ endTime: "00:20" }).errors.end).toBe(FINISH_MESSAGES.endBeforeStart)
    expect(resolve({ startTime: "01:00", endTime: "01:00" }).errors.end).toBe(FINISH_MESSAGES.endBeforeStart)
  })

  it("refuses a session under a minute", () => {
    // 00:29:43 to 00:30 is 17 seconds; to 00:31 is 77.
    expect(resolve({ endTime: "00:30" }).errors.end).toBe(FINISH_MESSAGES.tooShort)
    expect(resolve({ endTime: "00:31" }).errors.end).toBeNull()
    // Exactly a minute is enough.
    expect(resolve({ startTime: "00:59", endTime: "01:00" }).errors.end).toBeNull()
    expect(FINISH_LIMITS.minSeconds).toBe(60)
  })

  it("refuses a session over 12 hours, and takes exactly 12", () => {
    expect(resolve({ startDate: "2026-12-06", startTime: "12:59" }).errors.end).toBe(FINISH_MESSAGES.tooLong)
    const twelve = resolve({ startDate: "2026-12-06", startTime: "13:00" })
    expect(twelve.errors.end).toBeNull()
    expect(twelve.durationSeconds).toBe(FINISH_LIMITS.maxSeconds)
  })

  it("refuses a start more than two days before now", () => {
    // Now is 01:02 on the 7th: 01:02 on the 5th is the edge.
    expect(resolve({ startDate: "2026-12-05", startTime: "01:02" }).errors.start).toBeNull()
    expect(resolve({ startDate: "2026-12-05", startTime: "01:01" }).errors.start).toBe(FINISH_MESSAGES.startTooOld)
  })

  it("an untouched start can age past two days while the screen is open", () => {
    const later = resolve({}, { now: STARTED + FINISH_LIMITS.startMaxAgeMs + 1 })
    expect(later.changed).toBe(false)
    expect(later.errors.start).toBe(FINISH_MESSAGES.startTooOld)
    expect(later.valid).toBe(false)
  })

  it("reads the boxes in the zone it is given", () => {
    const london = prefillFinishTimes(STARTED, FINISHED, "Europe/London")
    const resolved = resolveFinishTimes({
      times: { ...london, startTime: "19:10" },
      initial: london,
      startedAt: STARTED,
      finishedAt: FINISHED,
      timeZone: "Europe/London",
      now: NOW,
    })
    expect(resolved.startedAt).toBe(Date.parse("2026-12-06T19:10:00Z"))
    expect(resolved.durationSeconds).toBe(20 * 60)
  })
})
