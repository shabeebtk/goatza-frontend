/**
 * The progress charts' arithmetic and words: rounded ticks, the range locks
 * (the server's rules), real time on the x axis, values in the player's
 * units, the change in words and the sentence a screen reader hears.
 */

import { describe, expect, it } from "vitest"

import type { Units } from "../types"
import {
    axisScale,
    bucketChipLabel,
    countNoun,
    formatChange,
    formatMinutesTotal,
    isDaysLocked,
    isWeeksLocked,
    niceTicks,
    pbLabelPlacement,
    periodWords,
    progressSentence,
    timeDomain,
    timeTicks,
    weekTooltip,
    weekTooltipParts,
    weeklySentence,
    weeklyTotalsLine,
    xPercent,
    yPercent,
} from "./progressChart"

const METRIC: Units = { units_weight: "kg", units_distance: "metric" }
const IMPERIAL: Units = { units_weight: "lb", units_distance: "imperial" }
const TODAY = "2026-12-06"

describe("niceTicks", () => {
    it.each([
        [0, 3, { integer: true }, [0, 1, 2, 3]],
        [31, 48, {}, [30, 40, 50]],
        [12.4, 14.1, {}, [12, 13, 14, 15]],
        [0, 145, { integer: true }, [0, 50, 100, 150]],
        [0, 0, { integer: true }, [0, 1]],
    ])("%s – %s → rounded ticks", (lo, hi, options, ticks) => {
        expect(niceTicks(lo, hi, options)).toEqual(ticks)
    })

    it("gives 3 to 5 ticks (3–4 gridlines) and never goes below 0", () => {
        for (const [lo, hi] of [
            [1, 7],
            [0.5, 0.9],
            [62.5, 80],
            [3, 3],
            [1200, 5400],
        ]) {
            const ticks = niceTicks(lo, hi)
            expect(ticks.length).toBeGreaterThanOrEqual(2)
            expect(ticks.length).toBeLessThanOrEqual(5)
            expect(ticks[0]).toBeLessThanOrEqual(Math.min(lo, hi))
            expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(Math.max(lo, hi))
            expect(ticks[0]).toBeGreaterThanOrEqual(0)
        }
    })

    it("places a value by its height in percent", () => {
        expect(yPercent(40, [30, 40, 50])).toBe(50)
        expect(yPercent(30, [30, 40, 50])).toBe(0)
        expect(yPercent(50, [30, 40, 50])).toBe(100)
    })
})

describe("range locks", () => {
    it("a range past the free history is locked; All is past any limit; no limit locks nothing", () => {
        expect(isDaysLocked(30, 90)).toBe(false)
        expect(isDaysLocked(90, 90)).toBe(false)
        expect(isDaysLocked(180, 90)).toBe(true)
        expect(isDaysLocked(0, 90)).toBe(true)
        expect(isDaysLocked(365, null)).toBe(false)
        expect(isDaysLocked(0, null)).toBe(false)
    })

    it("weeks follow the server: N days show ceil(N / 7) weeks", () => {
        expect(isWeeksLocked(12, 90)).toBe(false)
        expect(isWeeksLocked(26, 90)).toBe(true)
        expect(isWeeksLocked(4, 20)).toBe(true)
        expect(isWeeksLocked(52, null)).toBe(false)
    })
})

describe("time on the x axis", () => {
    it("a range runs from its first day to today; All from the first session", () => {
        expect(timeDomain(90, "2026-10-01", TODAY)).toEqual({ start: "2026-09-08", end: TODAY, span: 89 })
        expect(timeDomain(0, "2026-11-01", TODAY)).toEqual({ start: "2026-11-01", end: TODAY, span: 35 })
    })

    it("spaces dates by real time, not by index", () => {
        const domain = timeDomain(0, "2026-11-01", TODAY)
        expect(xPercent("2026-11-01", domain)).toBe(0)
        expect(xPercent("2026-11-02", domain)).toBeCloseTo(100 / 35)
        expect(xPercent(TODAY, domain)).toBe(100)
        expect(timeTicks(domain)).toEqual(["2026-11-01", "2026-11-19", TODAY])
    })

    it("says the period", () => {
        expect(periodWords(90, "2026-10-01", TODAY)).toBe("over 90 days")
        expect(periodWords(180, null, TODAY)).toBe("over 6 months")
        expect(periodWords(365, null, TODAY)).toBe("over a year")
        expect(periodWords(0, "2026-03-03", TODAY)).toBe("since 3 Mar")
    })
})

describe("axisScale", () => {
    it("plots in the player's units and labels the ticks in them", () => {
        const lb = axisScale("weight_kg", IMPERIAL, 100)
        expect(lb.toAxis(45.359237)).toBe(100)
        expect(lb.label(100)).toBe("100 lb")
        expect(axisScale("distance_m", METRIC, 1500).label(1.5)).toBe("1.5 km")
        expect(axisScale("distance_m", METRIC, 400).label(400)).toBe("400 m")
        expect(axisScale("seconds", METRIC, 90).label(90)).toBe("1:30")
        expect(axisScale("seconds", METRIC, 30).label(12.5)).toBe("12.5 s")
        expect(axisScale("count", METRIC, 48).integer).toBe(true)
    })
})

describe("words", () => {
    it("names a count the way the session headline does", () => {
        expect(countNoun("count", "ball_mastery")).toEqual(["touch", "touches"])
        expect(countNoun("count", "shooting")).toBeNull()
        expect(countNoun("reps")).toEqual(["rep", "reps"])
    })

    it.each([
        [{ key: "most_in_time", field: "count", best: "max" }, 31, 48, METRIC, "ball_mastery", "+17 touches"],
        [{ key: "fastest", field: "seconds", best: "min" }, 12.85, 12.43, METRIC, null, "0.42 s faster"],
        [{ key: "fastest", field: "seconds", best: "min" }, 12.43, 13, METRIC, null, "0.57 s slower"],
        [{ key: "longest", field: "seconds", best: "max" }, 30, 45, METRIC, null, "15 s longer"],
        [{ key: "heaviest", field: "weight_kg", best: "max" }, 60, 62.5, METRIC, null, "+2.5 kg"],
        [{ key: "heaviest", field: "weight_kg", best: "max" }, 60, 62.5, IMPERIAL, null, "+5.5 lb"],
        [{ key: "farthest", field: "distance_m", best: "max" }, 30, 20, METRIC, null, "−10 m"],
        [{ key: "most_reps", field: "reps", best: "max" }, 10, 11, METRIC, null, "+1 rep"],
        [{ key: "most_count", field: "count", best: "max" }, 10, 15, METRIC, "shooting", "+5"],
        [{ key: "most_reps", field: "reps", best: "max" }, 10, 10, METRIC, null, "No change"],
    ] as const)("%o %s → %s", (metric, first, latest, units, category, words) => {
        expect(formatChange(metric, first, latest, units, category)).toBe(words)
    })

    it("labels a bucket chip by what it is", () => {
        expect(bucketChipLabel("most_in_time", { bucket: 30, label: "Most in 30s" }, METRIC)).toBe("30 s")
        expect(bucketChipLabel("fastest_over", { bucket: 20, label: "Fastest 20 m" }, METRIC)).toBe("20 m")
        expect(bucketChipLabel("fastest_over", { bucket: 20, label: "Fastest 20 m" }, IMPERIAL)).toBe("22 yd")
        expect(bucketChipLabel("most_made", { bucket: 10, label: "Most made of 10" }, METRIC)).toBe("of 10")
        expect(bucketChipLabel("most_rounds", { bucket: 0, label: "Most rounds" }, METRIC)).toBe("No limit")
        expect(bucketChipLabel("new_thing", { bucket: 5, label: "Something 5" }, METRIC)).toBe("Something 5")
    })
})

describe("progressSentence", () => {
    const base = {
        metric: { key: "most_in_time", label: "Most in 30s", field: "count", best: "max" as const },
        bucket: 30,
        range: { days_requested: 90, days_shown: 90, limited: false },
    }
    const points = (values: number[], dates?: string[]) =>
        values.map((value, index) => ({
            date: dates?.[index] ?? `2026-11-${String(index + 1).padStart(2, "0")}`,
            value,
            session_id: `s-${index}`,
        }))

    it("best, up from the first, over the range", () => {
        expect(
            progressSentence({ ...base, series: [{ side: "", points: points([31, 40, 48]) }] }, METRIC, TODAY, "ball_mastery")
        ).toBe("Best 48 touches in 30 s, up from 31 touches over 90 days.")
    })

    it("a time to beat goes down from the first", () => {
        expect(
            progressSentence(
                {
                    ...base,
                    metric: { key: "fastest", label: "Fastest", field: "seconds", best: "min" },
                    bucket: 0,
                    series: [{ side: "", points: points([14.1, 13, 12.43]) }],
                },
                METRIC,
                TODAY
            )
        ).toBe("Best 12.43 s, down from 14.1 s over 90 days.")
    })

    it("per side, one clause each; a side with no gain says only its best", () => {
        expect(
            progressSentence(
                {
                    ...base,
                    metric: { key: "most_reps", label: "Most reps", field: "reps", best: "max" },
                    bucket: 0,
                    series: [
                        { side: "left", points: points([15, 20]) },
                        { side: "right", points: points([18, 18]) },
                    ],
                },
                METRIC,
                TODAY
            )
        ).toBe("Left best 20 reps, up from 15 reps; Right best 18 reps over 90 days.")
    })

    it("everything is since the first session; nothing is null", () => {
        const all = { ...base, range: { days_requested: 0, days_shown: 0, limited: false } }
        expect(
            progressSentence({ ...all, series: [{ side: "", points: points([31, 48], ["2026-03-03", "2026-11-01"]) }] }, METRIC, TODAY, "ball_mastery")
        ).toBe("Best 48 touches in 30 s, up from 31 touches since 3 Mar.")
        expect(progressSentence({ ...base, series: [] }, METRIC, TODAY)).toBeNull()
    })
})

describe("weeks", () => {
    const week = (start: string, sessions: number, minutes: number, matches = 0) => ({ start, sessions, minutes, sets: 0, matches })

    it("totals: sessions, hours and minutes, active weeks", () => {
        expect(weeklyTotalsLine({ sessions: 12, minutes: 365, active_weeks: 4 })).toBe("12 sessions · 6 h 05 min · 4 active weeks")
        expect(weeklyTotalsLine({ sessions: 1, minutes: 45, active_weeks: 1 })).toBe("1 session · 45 min · 1 active week")
        expect(formatMinutesTotal(60)).toBe("1 h 00 min")
    })

    it("a week's tooltip", () => {
        expect(weekTooltip(week("2026-11-30", 2, 45, 1), TODAY)).toBe("Week of 30 Nov: 2 sessions · 45 min · 1 match")
        expect(weekTooltip(week("2026-11-23", 1, 20, 0), TODAY)).toBe("Week of 23 Nov: 1 session · 20 min · 0 matches")
    })

    it("the tooltip's pieces: the week, then the facts", () => {
        expect(weekTooltipParts(week("2026-11-30", 2, 45, 1), TODAY)).toEqual({
            week: "Week of 30 Nov",
            facts: ["2 sessions", "45 min", "1 match"],
        })
    })

    it("a chart's sentence", () => {
        const weeks = [week("2026-11-16", 1, 20), week("2026-11-23", 3, 70), week("2026-11-30", 2, 45)]
        expect(weeklySentence("Sessions per week", weeks, (w) => w.sessions, ["session", "sessions"], TODAY)).toBe(
            "Sessions per week over 3 weeks: 6 sessions in all, most 3 in the week of 23 Nov."
        )
        expect(weeklySentence("Minutes per week", [week("2026-11-30", 0, 0)], (w) => w.minutes, ["minute", "minutes"], TODAY)).toBe(
            "Minutes per week over 1 week: none yet."
        )
    })
})

describe("pbLabelPlacement", () => {
    const at = (x: number, y: number) => ({ x, y })

    it("an improving player: the best is the latest, so the label goes left, above the line when there is room", () => {
        // A max metric climbing to its best at the right end.
        expect(pbLabelPlacement(70, [at(5, 10), at(30, 30), at(60, 50), at(100, 70)])).toEqual({ end: "left", below: false })
    })

    it("a line near the top has no room above it: below, at the far end from the data", () => {
        expect(pbLabelPlacement(85, [at(0, 15), at(50, 60), at(100, 85)])).toEqual({ end: "left", below: true })
    })

    it("a time (less is better) falling to its best: left, below the line, away from the data above it", () => {
        expect(pbLabelPlacement(40, [at(20, 90), at(60, 60), at(100, 40)])).toEqual({ end: "left", below: true })
        // Near the bottom there is no room below.
        expect(pbLabelPlacement(10, [at(20, 77), at(100, 10)])).toEqual({ end: "left", below: false })
    })

    it("an old best (the latest points far from it): the right end, as before", () => {
        expect(pbLabelPlacement(60, [at(0, 60), at(50, 30), at(100, 20)])).toEqual({ end: "right", below: false })
    })

    it("a tie, or no points near either end: the right end", () => {
        expect(pbLabelPlacement(50, [at(50, 10)])).toEqual({ end: "right", below: false })
        expect(pbLabelPlacement(50, [])).toEqual({ end: "right", below: false })
    })

    it("per side: the nearest point of either line counts", () => {
        // Left line far below; right line reaches the best at the right end.
        expect(pbLabelPlacement(80, [at(10, 20), at(100, 50), at(10, 45), at(100, 80)])).toEqual({ end: "left", below: false })
    })
})
