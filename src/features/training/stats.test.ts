/**
 * computeLocalStats: the numbers a session shows before the server has seen
 * it (the finish step, "Saved on this phone"). It mirrors the backend's
 * compute_stats, so these pin the same rules: which measures count as work
 * time and as counts, "touches" vs "reps_touches", volume, on target, and the
 * order the highlight is chosen in.
 */

import { describe, expect, it } from "vitest"

import { computeLocalStats, type StatsExercise } from "./stats"

const ex = (measure: string, sets: StatsExercise["sets"], categoryKey = "strength"): StatsExercise => ({
  measure,
  categoryKey,
  sets,
})

describe("computeLocalStats", () => {
  it("is all zeros with no highlight for nothing", () => {
    expect(computeLocalStats([])).toEqual({
      exercises: 0,
      sets: 0,
      reps: 0,
      count: 0,
      made: 0,
      attempts: 0,
      distance_m: 0,
      volume_kg: 0,
      work_seconds: 0,
      highlight: null,
    })
  })

  it("counts only exercises with sets, and every saved set", () => {
    const stats = computeLocalStats([
      ex("reps", [{ reps: 10 }, { reps: 8 }]),
      ex("reps", []),
      ex("distance", [{ distance_m: 100 }]),
    ])
    expect(stats.exercises).toBe(2)
    expect(stats.sets).toBe(3)
    expect(stats.reps).toBe(18)
    expect(stats.distance_m).toBe(100)
  })

  it("work time is the seconds of time, count_in_time and rounds only", () => {
    const stats = computeLocalStats([
      ex("time", [{ seconds: 30 }, { seconds: 45 }]),
      ex("count_in_time", [{ seconds: 20, count: 15 }]),
      ex("rounds", [{ seconds: 60.5, rounds: 3 }]),
      ex("time_to_complete", [{ seconds: 12.34 }]),
      ex("distance_time", [{ distance_m: 400, seconds: 80 }]),
    ])
    expect(stats.work_seconds).toBe(155.5)
  })

  it("counts come from count and count_in_time, whole numbers", () => {
    const stats = computeLocalStats([
      ex("count", [{ count: 50 }, { count: 10.7 }], "ball_mastery"),
      ex("count_in_time", [{ seconds: 30, count: 25 }], "ball_mastery"),
    ])
    expect(stats.count).toBe(85)
    expect(stats.highlight).toEqual({ kind: "touches", value: 85, of: null })
  })

  it("is touches only when every count exercise is ball_mastery", () => {
    const onlyBall = computeLocalStats([
      ex("count", [{ count: 40 }], "ball_mastery"),
      // A non-count exercise in another category doesn't matter.
      ex("reps", [{ reps: 10 }], "strength"),
    ])
    expect(onlyBall.highlight?.kind).toBe("touches")

    const mixed = computeLocalStats([
      ex("count", [{ count: 40 }], "ball_mastery"),
      ex("count", [{ count: 20 }], "conditioning"),
    ])
    expect(mixed.highlight).toEqual({ kind: "reps_touches", value: 60, of: null })
  })

  it("volume is weight × reps, to 2 dp", () => {
    const stats = computeLocalStats([
      ex("weight_reps", [
        { weight_kg: 62.5, reps: 8 },
        { weight_kg: 10.333, reps: 3 },
        { weight_kg: 20, reps: null },
      ]),
    ])
    expect(stats.volume_kg).toBe(531)
    expect(stats.reps).toBe(11)
  })

  it("on target is made out of attempts", () => {
    const stats = computeLocalStats([
      ex("made_attempts", [
        { made: 7, attempts: 10 },
        { made: 3, attempts: 5 },
      ]),
      ex("reps", [{ reps: 20 }]),
    ])
    expect(stats.made).toBe(10)
    expect(stats.attempts).toBe(15)
    expect(stats.highlight).toEqual({ kind: "on_target", value: 10, of: 15 })
  })

  it("chooses the highlight in order: count, made, reps, distance, volume", () => {
    expect(
      computeLocalStats([ex("count", [{ count: 5 }], "x"), ex("made_attempts", [{ made: 3, attempts: 4 }])]).highlight
        ?.kind
    ).toBe("reps_touches")
    expect(computeLocalStats([ex("reps", [{ reps: 12 }]), ex("distance", [{ distance_m: 200 }])]).highlight).toEqual({
      kind: "reps",
      value: 12,
      of: null,
    })
    expect(computeLocalStats([ex("distance", [{ distance_m: 200 }])]).highlight).toEqual({
      kind: "distance",
      value: 200,
      of: null,
    })
    // Reps below one round down to 0 reps, so volume is what's left.
    expect(computeLocalStats([ex("weight_reps", [{ weight_kg: 100, reps: 0.5 }])]).highlight).toEqual({
      kind: "volume",
      value: 50,
      of: null,
    })
    expect(computeLocalStats([ex("time", [{ seconds: 30 }])]).highlight).toBeNull()
  })
})
