/**
 * The challenge words. What this pins: the date ranges (one month, two
 * months, two years, one day, the year only when it isn't this one); the time
 * line at every edge (last day, one day, starts tomorrow, ended) and its tone
 * (urgent on the last two days, never on an upcoming or ended one); the progress
 * line's units, separators and stop at the target; players with separators;
 * when Join and Leave are offered; and the edit toast's challenge line.
 */

import { describe, expect, it } from "vitest"

import { challengeView, completedView, joinedView, pastView, upcomingView } from "./__fixtures__/challenges"
import {
    canJoin,
    canLeave,
    challengeDates,
    challengePhase,
    challengeProgress,
    challengeProgressLine,
    challengeStatus,
    challengeTimeLine,
    challengeTimeTone,
    challengeToastLine,
    participantsLine,
} from "./challengeFormat"

describe("challengeDates", () => {
    it("one month: 1–31 Jan", () => {
        expect(challengeDates("2027-01-01", "2027-01-31", "2027-01-19")).toBe("1–31 Jan")
    })

    it("two months: 28 Jan – 3 Feb", () => {
        expect(challengeDates("2027-01-28", "2027-02-03", "2027-01-19")).toBe("28 Jan – 3 Feb")
    })

    it("adds the year when it isn't this one", () => {
        expect(challengeDates("2027-01-01", "2027-01-31", "2026-12-20")).toBe("1–31 Jan 2027")
        expect(challengeDates("2027-01-28", "2027-02-03", "2026-12-20")).toBe("28 Jan – 3 Feb 2027")
    })

    it("across a new year, both years", () => {
        expect(challengeDates("2026-12-28", "2027-01-03", "2026-12-20")).toBe("28 Dec 2026 – 3 Jan 2027")
    })

    it("one day: 12 Mar", () => {
        expect(challengeDates("2027-03-12", "2027-03-12", "2027-01-01")).toBe("12 Mar")
    })
})

describe("challengeTimeLine", () => {
    it("counts the days left, and says the last day", () => {
        expect(challengeTimeLine({ days_left: 12, starts_in_days: null })).toBe("12 days left")
        expect(challengeTimeLine({ days_left: 1, starts_in_days: null })).toBe("1 day left")
        expect(challengeTimeLine({ days_left: 0, starts_in_days: null })).toBe("Last day")
    })

    it("counts the days to the start", () => {
        expect(challengeTimeLine({ days_left: null, starts_in_days: 5 })).toBe("Starts in 5 days")
        expect(challengeTimeLine({ days_left: null, starts_in_days: 1 })).toBe("Starts tomorrow")
    })

    it("says Ended once over", () => {
        expect(challengeTimeLine({ days_left: null, starts_in_days: null })).toBe("Ended")
    })

    it("names the phase", () => {
        expect(challengePhase(challengeView())).toBe("active")
        expect(challengePhase(upcomingView())).toBe("upcoming")
        expect(challengePhase(pastView())).toBe("past")
    })
})

describe("challengeTimeTone", () => {
    it("running until the last two days, then urgent", () => {
        expect(challengeTimeTone({ days_left: 12, starts_in_days: null })).toBe("running")
        expect(challengeTimeTone({ days_left: 3, starts_in_days: null })).toBe("running")
        expect(challengeTimeTone({ days_left: 2, starts_in_days: null })).toBe("urgent")
        expect(challengeTimeTone({ days_left: 1, starts_in_days: null })).toBe("urgent")
        expect(challengeTimeTone({ days_left: 0, starts_in_days: null })).toBe("urgent")
    })

    it("upcoming and ended are never urgent, however close", () => {
        expect(challengeTimeTone({ days_left: null, starts_in_days: 1 })).toBe("upcoming")
        expect(challengeTimeTone({ days_left: null, starts_in_days: null })).toBe("ended")
    })
})

describe("the progress line", () => {
    it("reads value / target unit, with separators", () => {
        expect(challengeProgressLine(joinedView())).toBe("6 / 12 sessions")
        expect(challengeProgressLine(joinedView({ value: 1250, target: 10000, unit: "minutes", unit_singular: "minute" }))).toBe(
            "1,250 / 10,000 minutes",
        )
    })

    it("uses the singular unit when the target is 1", () => {
        expect(challengeProgressLine(joinedView({ value: 0, target: 1, unit: "matches", unit_singular: "match" }))).toBe("0 / 1 match")
    })

    it("stops at the target, and reads nothing as 0", () => {
        expect(challengeProgressLine(completedView({ value: 15 }))).toBe("12 / 12 sessions")
        expect(challengeProgressLine(challengeView())).toBe("0 / 12 sessions")
    })

    it("the bar's fraction is clamped to 0..1", () => {
        expect(challengeProgress(6, 12)).toBe(0.5)
        expect(challengeProgress(20, 12)).toBe(1)
        expect(challengeProgress(null, 12)).toBe(0)
        expect(challengeProgress(3, 0)).toBe(0)
    })
})

describe("players, status, join and leave", () => {
    it("counts players with separators", () => {
        expect(participantsLine(1250)).toBe("1,250 players")
        expect(participantsLine(1)).toBe("1 player")
        expect(participantsLine(0)).toBe("0 players")
    })

    it("names the player's place", () => {
        expect(challengeStatus(challengeView())).toBe("open")
        expect(challengeStatus(joinedView())).toBe("joined")
        expect(challengeStatus(completedView())).toBe("completed")
    })

    it("offers Join until it is over, and only to someone not in it", () => {
        expect(canJoin(challengeView())).toBe(true)
        expect(canJoin(upcomingView())).toBe(true)
        expect(canJoin(joinedView())).toBe(false)
        expect(canJoin(pastView({ joined: false }))).toBe(false)
    })

    it("offers Leave while joined, not completed and not over", () => {
        expect(canLeave(joinedView())).toBe(true)
        expect(canLeave(upcomingView({ joined: true, value: 0 }))).toBe(true)
        expect(canLeave(completedView())).toBe(false)
        expect(canLeave(pastView())).toBe(false)
        expect(canLeave(challengeView())).toBe(false)
    })
})

describe("challengeToastLine", () => {
    it("names the challenge an edit completed, +N more for several", () => {
        expect(challengeToastLine([{ name: "January Kickoff", completed_now: true }])).toBe("Challenge complete: January Kickoff")
        expect(
            challengeToastLine([
                { name: "A", completed_now: false },
                { name: "B", completed_now: true },
                { name: "C", completed_now: true },
            ]),
        ).toBe("Challenge complete: B +1 more")
    })

    it("is empty when none completed now", () => {
        expect(challengeToastLine([{ name: "A", completed_now: false }])).toBe("")
        expect(challengeToastLine([])).toBe("")
    })
})
