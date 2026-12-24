/**
 * Stepping the quality down. What this pins: a phone that keeps up is left
 * alone; a slow one steps down, once per measurement, and never back up; a
 * phone the system holds to 30 frames (Low Power Mode) gets its quality back;
 * a hidden tab is not a slow phone.
 */

import { describe, expect, it } from "vitest"

import { createFrameWatch, nextLevel, QUALITY, startLevel } from "./quality"

const feed = (watch: (ms: number) => number | null, ms: number, frames = 65) => {
    let answer: number | null = null
    for (let i = 0; i < frames; i++) answer = watch(ms) ?? answer
    return answer
}

describe("where it starts", () => {
    it("lower only on a phone that says it is weak", () => {
        expect(startLevel({ hardwareConcurrency: 8, deviceMemory: 4 })).toBe(0)
        expect(startLevel({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(1)
        expect(startLevel({ hardwareConcurrency: 4, deviceMemory: 4 })).toBe(1)
        // An iPhone: few cores, no memory reported, and fast.
        expect(startLevel({ hardwareConcurrency: 4 })).toBe(0)
        expect(startLevel({})).toBe(0)
    })
})

describe("the watch", () => {
    it("leaves a phone that keeps up alone, for good", () => {
        const watch = createFrameWatch(0)
        expect(feed(watch, 16.7)).toBeNull()
        expect(feed(watch, 60)).toBeNull()
    })

    it("steps a slow phone down to the last level and stops", () => {
        const watch = createFrameWatch(0)
        expect(feed(watch, 55)).toBe(1)
        expect(feed(watch, 48)).toBe(2)
        expect(feed(watch, 48, 400)).toBeNull()
    })

    it("stops at the middle when that is enough", () => {
        const watch = createFrameWatch(0)
        expect(feed(watch, 40)).toBe(1)
        expect(feed(watch, 17, 400)).toBeNull()
    })

    it("gives the quality back when the system caps the frames", () => {
        const watch = createFrameWatch(0)
        expect(feed(watch, 33.3)).toBe(1)
        expect(feed(watch, 33.3)).toBe(0)
        expect(feed(watch, 33.3, 400)).toBeNull()
    })

    it("ignores a tab that was hidden", () => {
        const watch = createFrameWatch(0)
        for (let i = 0; i < 200; i++) expect(watch(5000)).toBeNull()
    })
})

describe("nextLevel", () => {
    it("never goes past the last level", () => {
        const last = QUALITY.length - 1
        expect(nextLevel({ level: last, start: 0, average: 90, previous: 95 })).toEqual({ level: last, done: true })
    })
})
