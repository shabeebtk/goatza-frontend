/**
 * The posed skeleton, over every drill we have (the backend's
 * `drill_animations.json`) and a set that uses the rest of the kit
 * (`kitDrills.json`: lying down, held things, other players, a ball in the
 * hands). What this pins: no limb is asked to reach further than it can, nothing
 * sinks into the floor, and a held ball is where the hands are.
 */

import { Vector3 } from "three"
import { describe, expect, it } from "vitest"

import { drillAnimationSchema } from "../../../drillAnimation"
import drills from "./__fixtures__/drillAnimations.json"
import kit from "./__fixtures__/kitDrills.json"
import { buildDrill, holdPose, poseSkeleton, touchPoint, type Skeleton } from "./figure"
import type { FigureMotion, Side } from "./motion"

const all = Object.entries({ ...drills, ...kit }).map(([slug, raw]) => [slug, drillAnimationSchema.parse(raw)] as const)
const SIDES: Side[] = [1, -1]
const times = (loop: number, count = 240) => Array.from({ length: count }, (_, i) => (i / count) * loop)

/** The worst of each, over one loop. */
function measure(motion: FigureMotion) {
    const worst = { leg: 0, arm: 0, floor: 1, knee: 1 }
    for (const t of times(motion.loop)) {
        const s = poseSkeleton(motion, t, null)
        for (const side of SIDES) {
            const foot = motion.foot(side, t)
            worst.leg = Math.max(worst.leg, s.legs[side].end.distanceTo(new Vector3(foot.x, foot.y, foot.z)))
            const hand = motion.hand(side, t)
            if (hand && hand.from === hand.to && hand.from.on === "hall") {
                worst.arm = Math.max(worst.arm, s.arms[side].end.distanceTo(new Vector3(...hand.from.at)))
            }
            for (const [up, along] of [[-0.1, 0.15], [-0.1, -0.06]]) {
                const p = new Vector3(0, up, along).applyQuaternion(s.boots[side].turn).add(s.boots[side].at)
                worst.floor = Math.min(worst.floor, p.y)
            }
            worst.knee = Math.min(worst.knee, s.legs[side].joint.y, s.arms[side].joint.y, s.arms[side].end.y)
        }
        worst.knee = Math.min(worst.knee, s.hips.at.y - 0.06, s.head.at.y - 0.06)
    }
    return worst
}

describe.each(all)("%s", (_slug, animation) => {
    const { motion, others } = buildDrill(animation)

    it("asks no leg and no arm to reach further than it can", () => {
        for (const figure of [motion, ...others.map((other) => other.motion)]) {
            const { leg, arm } = measure(figure)
            expect(leg).toBeLessThan(0.03)
            expect(arm).toBeLessThan(0.03)
        }
    })

    it("keeps everybody above the floor", () => {
        for (const figure of [motion, ...others.map((other) => other.motion)]) {
            const { floor, knee } = measure(figure)
            expect(floor).toBeGreaterThan(-0.025)
            expect(knee).toBeGreaterThan(0.015)
        }
    })

    it("never moves the ball through the floor, or in a jump", () => {
        if (!motion.ball) return
        let last: Vector3 | null = null
        for (const t of times(motion.loop, 1200)) {
            if (!motion.ballShown(t)) {
                last = null
                continue
            }
            const at = new Vector3(...motion.ball(t))
            expect(at.y).toBeGreaterThan(0.1)
            // 40 m a second is harder than anyone shoots.
            if (last) expect(at.distanceTo(last)).toBeLessThan((motion.loop / 1200) * 40 + 0.001)
            last = at
        }
    })
})

const read = (extra: object) =>
    drillAnimationSchema.parse({
        v: 2,
        loop: 2,
        right_foot: [[0, -0.12, 0.107, 0, 0, 0], [1, -0.12, 0.107, 0, 0, 0]],
        left_foot: "same",
        body: [[0, 0, 0.94, 0, 0, 0, 0], [1, 0, 0.94, 0, 0, 0, 0]],
        ...extra,
    })
const at = (extra: object, t = 0): Skeleton => {
    const { motion } = buildDrill(read(extra))
    return poseSkeleton(motion, t, null)
}

describe("the hands", () => {
    it("go to a point in the hall, or from the chest, and the left can do the same or take turns", () => {
        const hall = at({ right_hand: [[0, -0.3, 1.3, 0.3], [1, -0.3, 1.3, 0.3]], left_hand: "same" })
        expect(hall.arms[-1].end.toArray().map((v) => +v.toFixed(3))).toEqual([-0.3, 1.3, 0.3])
        expect(hall.arms[1].end.x).toBeCloseTo(0.3, 3)
        const taking = { right_hand: [[0, "body", -0.2, 0, 0.4], [1, "body", -0.2, -0.3, 0]], left_hand: "alternate" }
        const now = at(taking)
        const later = at(taking, 1)
        expect(now.arms[-1].end.z).toBeCloseTo(later.arms[1].end.z, 6)
        expect(now.arms[-1].end.z).toBeGreaterThan(now.arms[1].end.z + 0.3)
    })

    it("let go and take hold without a jump", () => {
        const { motion } = buildDrill(read({ right_hand: [[0, "free"], [0.5, -0.3, 1.2, 0.3], [1, -0.3, 1.2, 0.3], [1.5, "free"]] }))
        let last = poseSkeleton(motion, 0, null).arms[-1].end.clone()
        for (const t of times(2, 400)) {
            const now = poseSkeleton(motion, t, null).arms[-1].end
            expect(now.distanceTo(last)).toBeLessThan(0.02)
            last = now.clone()
        }
    })
})

describe("turning and lying down", () => {
    it("turns right round, knees, arms and head with him", () => {
        const away = at({
            right_foot: [[0, 0.12, 0.107, 0, Math.PI, 0], [1, 0.12, 0.107, 0, Math.PI, 0]],
            left_foot: [[0, -0.12, 0.107, 0, Math.PI, 0], [1, -0.12, 0.107, 0, Math.PI, 0]],
            body: [[0, 0, 0.85, 0, Math.PI, 0, 0.1], [1, 0, 0.85, 0, Math.PI, 0, 0.1]],
        })
        expect(away.legs[-1].joint.z).toBeLessThan(-0.05)
        expect(away.arms[-1].end.x).toBeGreaterThan(0.15)
        expect(new Vector3(0, 0, 1).applyQuaternion(away.head.turn).z).toBeLessThan(-0.9)
    })

    it("on his back his chest faces up and his head is behind his hips", () => {
        const lying = at({
            right_foot: [[0, -0.12, 0.107, 0.45, 0, 0], [1, -0.12, 0.107, 0.45, 0, 0]],
            body: [[0, 0, 0.13, 0, 0, 0, -1.5, 0, -1.5, 0], [1, 0, 0.13, 0, 0, 0, -1.5, 0, -1.5, 0]],
        })
        expect(new Vector3(0, 0, 1).applyQuaternion(lying.chest.turn).y).toBeGreaterThan(0.95)
        expect(lying.head.at.z).toBeLessThan(-0.5)
        expect(lying.legs[-1].joint.y).toBeGreaterThan(0.35)
    })
})

describe("the ball in version 2", () => {
    const rolls = { ball: [[0, 0, 0.4], [0.5, 0, 2], [0.6, 0, 2, 0.11], [1.2, 0, 0.5, 0.11], [1.3, 0, 0.4]], touches: [[0, "R"], [0.5, "bounce"]] }

    it("rolls between two keys on the turf and flies as soon as one has a height", () => {
        const { motion } = buildDrill(read(rolls))
        expect(motion.airborne(0.25)).toBe(false)
        expect(motion.airborne(0.9)).toBe(true)
        expect(motion.ball?.(0.25)[1]).toBeCloseTo(0.11, 6)
        expect(motion.ball?.(0.9)[1]).toBeCloseTo(0.11 + (9.81 * 0.36) / 8, 3)
        expect(motion.airborne(1.6)).toBe(false)
    })

    it("sits in his hands, or in another player's, and can leave the picture", () => {
        const hands = { right_hand: [[0, "body", -0.1, 0, 0.4], [1, "body", -0.1, 0.1, 0.4]], left_hand: "same" }
        const mine = buildDrill(read({ ...hands, ball: [[0, "hands"], [1, "hands"]] }))
        const s = poseSkeleton(mine.motion, 0.4, null)
        expect(new Vector3(...(mine.motion.ball?.(0.4) ?? [0, 0, 0])).distanceTo(holdPose(s, "hands").at)).toBeLessThan(1e-6)

        const his = buildDrill(read({ ball: [[0, "hands", 1], [1, "hands", 1]], others: [{ ...hands, at: [0, 3], turn: Math.PI }] }))
        const [x, y, z] = his.motion.ball?.(0.4) ?? [0, 0, 0]
        expect(x).toBeCloseTo(0, 6)
        expect(y).toBeGreaterThan(1)
        expect(z).toBeLessThan(2.7)

        const gone = buildDrill(read({ ball: [[0, 0, 0.4], [1, "gone"]] })).motion
        expect([gone.ballShown(0.5), gone.ballShown(1.5)]).toEqual([true, false])
    })

    it("is met by any part of him, but not by a wall", () => {
        const s = at({})
        expect(touchPoint(s, "head")?.y).toBeGreaterThan(1.5)
        expect(touchPoint(s, "chest")?.y).toBeGreaterThan(1.1)
        expect(touchPoint(s, "left_thigh")?.x).toBeGreaterThan(0)
        expect(touchPoint(s, "right_hand")?.x).toBeLessThan(0)
        expect(touchPoint(s, "bounce")).toBeNull()
    })
})

describe("the ground moving any way", () => {
    it("sideways: a planted foot goes back as fast as the ground", () => {
        const { motion } = buildDrill(
            read({ travel: [1, 0], right_foot: [[0, 0.1, 0.107, 0, 0, 0], [1, 0.1, 0.107, 0, 0, 0], [1.5, 0.6, 0.2, 0, 0, 0]], left_foot: "alternate" })
        )
        expect(motion.velocity).toEqual([0.5, 0])
        expect(motion.foot(-1, 0.2).x - motion.foot(-1, 0.8).x).toBeCloseTo(0.3, 6)
    })
})
