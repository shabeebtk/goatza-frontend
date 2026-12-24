/**
 * How much the player draws. It starts high, watches its own frames, and steps
 * down once if a phone can't keep up. It never steps back up: a picture that
 * keeps changing sharpness is worse than a slightly soft one.
 */

export type Quality = {
    pixelRatio: number
    shadowSize: number
    grass: boolean
    /** The most frames drawn a second. */
    fps: number
}

export const QUALITY: readonly Quality[] = [
    { pixelRatio: 2, shadowSize: 2048, grass: true, fps: 90 },
    { pixelRatio: 1.5, shadowSize: 1024, grass: true, fps: 60 },
    { pixelRatio: 1, shadowSize: 512, grass: false, fps: 30 },
]

/** Slower than this on average (about 42 frames a second) is too slow. */
const SLOW_MS = 24
const WARM_UP_FRAMES = 20
const SAMPLE_FRAMES = 45

export function startLevel(nav: { hardwareConcurrency?: number; deviceMemory?: number }): number {
    const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 3
    // iPhones report 4 to 6 cores and no memory at all, and are not weak.
    return weak && nav.deviceMemory !== undefined ? 1 : 0
}

/**
 * What to do with one measured average. A phone in Low Power Mode is held to
 * 30 frames a second by the system: drawing less changes nothing there, so when
 * a step down did not help and the pace is that of a 30 fps cap, the quality
 * goes back up and the watch ends.
 */
export function nextLevel(input: { level: number; start: number; average: number; previous: number | null }): {
    level: number
    done: boolean
} {
    const { level, start, average, previous } = input
    if (average <= SLOW_MS) return { level, done: true }
    const capped = previous !== null && average > 28 && average < 38 && average > previous * 0.85
    if (capped) return { level: start, done: true }
    if (level >= QUALITY.length - 1) return { level, done: true }
    // The last level draws 30 frames a second by choice, so there is nothing left to measure.
    return { level: level + 1, done: level + 1 >= QUALITY.length - 1 }
}

/** Feed it the time between frames; it answers with a new level when there is one. */
export function createFrameWatch(start: number) {
    let level = start
    let done = start >= QUALITY.length - 1
    let previous: number | null = null
    let frames = 0
    let total = 0
    return (ms: number): number | null => {
        // A tab that was hidden, or a phone that was locked, is not a slow phone.
        if (done || ms > 250) return null
        frames += 1
        if (frames <= WARM_UP_FRAMES) return null
        total += ms
        if (frames < WARM_UP_FRAMES + SAMPLE_FRAMES) return null
        const average = total / SAMPLE_FRAMES
        const next = nextLevel({ level, start, average, previous })
        previous = average
        frames = 0
        total = 0
        done = next.done
        if (next.level === level) return null
        level = next.level
        return level
    }
}
