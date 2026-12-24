/**
 * The movement maths, over the real drills (the fixture is the backend's
 * `apps/training/data/drill_animations.json`). What this pins: a loop closes
 * without a jump; the ball never sinks and never passes through a boot; a
 * planted foot does not slide; no leg is asked to reach further than it can;
 * the left foot mirrors the right; a flying ball obeys gravity.
 */

import { describe, expect, it } from "vitest"

import { drillAnimationSchema, type DrillAnimation } from "../../../drillAnimation"
import fixtures from "./__fixtures__/drillAnimations.json"
import { ankleOnBall, BALL_RADIUS, buildMotion, loopingCurve, type FootPose, type Side, type Vec3 } from "./motion"

const drills = Object.entries(fixtures).map(([slug, raw]) => [slug, drillAnimationSchema.parse(raw)] as [string, DrillAnimation])
const SIDES: Side[] = [1, -1]
const LEG = 0.88

const times = (loop: number, count = 400) => Array.from({ length: count }, (_, i) => (i / count) * loop)
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** A point of the boot, from the ankle: `forward` along it, `up` above the ankle. */
const onBoot = (foot: FootPose, forward: number, up: number): Vec3 => {
    const along = forward * Math.cos(foot.lift) - up * Math.sin(foot.lift)
    return [foot.x + along * Math.sin(foot.turn), foot.y + forward * Math.sin(foot.lift) + up * Math.cos(foot.lift), foot.z + along * Math.cos(foot.turn)]
}
const toLine = (p: Vec3, a: Vec3, b: Vec3) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const f = Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)))
    return apart(p, [a[0] + d[0] * f, a[1] + d[1] * f, a[2] + d[2] * f])
}

describe.each(drills)("%s", (_slug, animation) => {
    const motion = buildMotion(animation)

    it("closes its loop without a jump", () => {
        for (const side of SIDES) {
            const before = motion.foot(side, motion.loop - 1e-4)
            const after = motion.foot(side, motion.loop + 1e-4)
            expect(apart([before.x, before.y, before.z], [after.x, after.y, after.z])).toBeLessThan(0.005)
        }
        if (motion.ball && motion.ballShown(motion.loop - 1e-4)) expect(apart(motion.ball(motion.loop - 1e-4), motion.ball(motion.loop + 1e-4))).toBeLessThan(0.005)
    })

    it("asks for the same thing one loop later", () => {
        const foot = motion.foot(1, 0.3)
        const later = motion.foot(1, 0.3 + motion.loop)
        expect(later.x).toBeCloseTo(foot.x, 6)
        expect(later.z).toBeCloseTo(foot.z, 6)
    })

    // Where the hips lean by themselves (`v: 2`) it takes the whole skeleton: figure.test.ts.
    it.runIf(animation.v === 1)("never asks a leg to reach further than it can", () => {
        for (const t of times(motion.loop)) {
            const body = motion.body(t)
            for (const side of SIDES) {
                const foot = motion.foot(side, t)
                const hip: Vec3 = [body.x + side * 0.092 * Math.cos(body.turn), body.y - 0.035, body.z - side * 0.092 * Math.sin(body.turn)]
                expect(apart(hip, [foot.x, foot.y, foot.z])).toBeLessThan(LEG + 0.02)
            }
        }
    })

    it("keeps the ball above the turf and out of the boots", () => {
        const { ball } = motion
        if (!ball) return
        for (const t of times(motion.loop)) {
            const at = ball(t)
            expect(at[1]).toBeGreaterThanOrEqual(BALL_RADIUS - 1e-9)
            for (const side of SIDES) {
                const foot = motion.foot(side, t)
                // 0.11 m of ball, plus the thinnest part of a boot.
                expect(toLine(at, onBoot(foot, -0.03, -0.045), onBoot(foot, 0.15, -0.045))).toBeGreaterThan(0.112)
            }
        }
    })

    it("keeps every foot on or above the turf", () => {
        for (const t of times(motion.loop)) {
            for (const side of SIDES) {
                const foot = motion.foot(side, t)
                expect(Math.min(onBoot(foot, 0.15, -0.105)[1], onBoot(foot, -0.06, -0.105)[1])).toBeGreaterThan(-0.02)
            }
        }
    })
})

describe("the ground moving under him", () => {
    it("a planted foot moves back exactly as fast as the ground", () => {
        const motion = buildMotion(drillAnimationSchema.parse(fixtures["cone-weave-dribble"]))
        expect(motion.velocity[1]).toBeCloseTo(1.2, 2)
        const a = motion.foot(-1, 0.62)
        const b = motion.foot(-1, 0.72)
        expect(a.y).toBeCloseTo(b.y, 6)
        expect(a.x).toBeCloseTo(b.x, 6)
        expect(a.z - b.z).toBeCloseTo(motion.velocity[1] * 0.1, 6)
    })
})

describe("left and right", () => {
    it("the left foot is the right one mirrored, half a loop later", () => {
        const motion = buildMotion(drillAnimationSchema.parse(fixtures["toe-taps"]))
        const right = motion.foot(-1, 0.1)
        const left = motion.foot(1, 0.1 + motion.loop / 2)
        expect(left.x).toBeCloseTo(-right.x, 9)
        expect(left.turn).toBeCloseTo(-right.turn, 9)
        for (const same of ["y", "z", "lift"] as const) expect(left[same]).toBeCloseTo(right[same], 9)
    })

    it("unless the drill has its own", () => {
        const motion = buildMotion(drillAnimationSchema.parse(fixtures["reverse-lunge-knee-drive"]))
        expect(motion.foot(1, 0.8).z).toBeCloseTo(0, 6)
        expect(motion.foot(-1, 0.9).z).toBeLessThan(-0.6)
    })
})

describe("the ball in the air", () => {
    it("rises and falls by gravity between two touches", () => {
        const motion = buildMotion(drillAnimationSchema.parse(fixtures["juggling"]))
        const flight = motion.loop / 2
        const ball = motion.ball as (t: number) => Vec3
        const top = ball(flight / 2)[1] - ball(0)[1]
        expect(top).toBeCloseTo((9.81 * flight * flight) / 8, 3)
        expect(ball(flight)[1]).toBeCloseTo(0.43, 6)
    })
})

describe("the curve", () => {
    it("never overshoots a key, so a planted foot stays planted", () => {
        const curve = loopingCurve([[0, 0], [0.2, 1], [0.6, 1], [0.8, 0]], 1)
        for (const t of times(1)) {
            const [v] = curve(t).values
            expect(v).toBeGreaterThanOrEqual(-1e-9)
            expect(v).toBeLessThanOrEqual(1 + 1e-9)
        }
        expect(curve(0.4).values[0]).toBe(1)
    })
})

describe("the sole on the ball", () => {
    it("rests on top of it", () => {
        const [x, y, z] = ankleOnBall(0.3, 0.4, 0, 0, 0, 0)
        expect(x).toBeCloseTo(0.3, 9)
        expect(z).toBeCloseTo(0.4, 9)
        expect(y).toBeCloseTo(2 * BALL_RADIUS + 0.1, 9)
    })
})

describe("the data check", () => {
    const taps = fixtures["toe-taps"]
    it("refuses what this version can't draw", () => {
        for (const bad of [{ ...taps, v: 3 }, { ...taps, loop: 0 }, { ...taps, body: [] }, { ...taps, right_foot: [[0, "heel", 0, 0, 0, 0]] }, null, "x"]) {
            expect(drillAnimationSchema.safeParse(bad).success).toBe(false)
        }
    })
    it("and reads an odd view or cone as the plain one", () => {
        const read = drillAnimationSchema.parse({ ...taps, view: "drone", cones: "circle" })
        expect(read.view).toBe("front")
        expect(read.cones).toBeNull()
    })
})
