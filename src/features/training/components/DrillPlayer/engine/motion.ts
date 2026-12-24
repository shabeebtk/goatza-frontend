/**
 * Movement data → where everything is at a given moment. Pure maths: no
 * three.js, no DOM, so it is tested in node.
 *
 * The feet are ANKLE positions. The ball rolls, or flies under real gravity
 * between two touches. Everything loops, and nothing here ever "integrates":
 * any moment can be asked for in any order.
 */

import type { DrillAnimation, FootKey } from "../../../drillAnimation"

export type Side = 1 | -1 // 1 = his left (+x), -1 = his right
export type Vec3 = [x: number, y: number, z: number]
export type FootPose = { x: number; y: number; z: number; turn: number; lift: number }
export type BodyPose = { x: number; y: number; z: number; turn: number; sideLean: number; forwardLean: number }

export type Motion = {
    loop: number
    /** Metres a second the ground moves back under him. */
    speed: number
    inAir: boolean
    ball: ((t: number) => Vec3) | null
    foot: (side: Side, t: number) => FootPose
    body: (t: number) => BodyPose
    touches: { t: number; side: Side }[]
}

export const BALL_RADIUS = 0.11
/** Ankle to the bottom of the studs, standing flat. */
const SOLE_DEPTH = 0.1
const GRAVITY = 9.81

export const lerp = (a: number, b: number, f: number) => a + (b - a) * f
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const smooth = (x: number) => {
    const c = clamp(x)
    return c * c * (3 - 2 * c)
}
/** `t` inside one loop, for a negative `t` too. */
export const wrap = (t: number, loop: number) => ((t % loop) + loop) % loop

type Curve = (t: number) => { values: number[]; key: number }

/**
 * A looping curve through timed keys that never overshoots them (a planted
 * foot stays planted). `breaks` are the times it may change direction sharply:
 * a touch. `advance` is how far each value moves on per loop.
 */
export function loopingCurve(keys: number[][], loop: number, breaks: number[] = [], advance: number[] = []): Curve {
    const count = keys.length
    const width = keys[0].length - 1
    const at = (i: number) => ((i % count) + count) % count
    const time = (i: number) => keys[at(i)][0] + loop * Math.floor(i / count)
    const value = (i: number, d: number) => keys[at(i)][d + 1] + (advance[d] ?? 0) * Math.floor(i / count)
    const slope = (i: number, d: number) => (value(i + 1, d) - value(i, d)) / (time(i + 1) - time(i))
    const sharp = keys.map((key) => breaks.some((b) => Math.abs(b - key[0]) < 2e-3))

    const tangent = (i: number, d: number, leaving: boolean) => {
        const before = slope(i - 1, d)
        const after = slope(i, d)
        if (sharp[at(i)]) return leaving ? after : before
        return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
    }

    return (t) => {
        const laps = Math.floor(t / loop)
        const u = t - laps * loop
        let i = count - 1
        while (i >= 0 && keys[i][0] > u) i--
        const step = time(i + 1) - time(i)
        const f = (u - time(i)) / step
        const f2 = f * f
        const f3 = f2 * f
        const values: number[] = []
        for (let d = 0; d < width; d++) {
            values.push(
                (2 * f3 - 3 * f2 + 1) * value(i, d) +
                    (f3 - 2 * f2 + f) * step * tangent(i, d, true) +
                    (3 * f2 - 2 * f3) * value(i + 1, d) +
                    (f3 - f2) * step * tangent(i + 1, d, false) +
                    (advance[d] ?? 0) * laps
            )
        }
        return { values, key: at(i) }
    }
}

/** The ankle that rests the sole on top of the ball: `along` heel to toe, `side` across the foot. */
export function ankleOnBall(ballX: number, ballZ: number, along: number, turn: number, lift: number, side: number): Vec3 {
    const down = -SOLE_DEPTH * Math.cos(lift) + along * Math.sin(lift)
    const forward = along * Math.cos(lift) + SOLE_DEPTH * Math.sin(lift)
    const back = -BALL_RADIUS * Math.sin(lift) - forward
    return [
        ballX + side * Math.cos(turn) + back * Math.sin(turn),
        BALL_RADIUS + BALL_RADIUS * Math.cos(lift) - down,
        ballZ - side * Math.sin(turn) + back * Math.cos(turn),
    ]
}

function ballMotion(animation: DrillAnimation): Motion["ball"] {
    const keys = animation.ball
    if (!keys) return null
    const { loop } = animation

    if (!animation.in_air) {
        const curve = loopingCurve(keys, loop, (animation.touches ?? []).map(([t]) => t))
        return (t) => {
            const [x, z] = curve(t).values
            return [x, BALL_RADIUS, z]
        }
    }

    return (t) => {
        const u = wrap(t, loop)
        let i = keys.length - 1
        while (i > 0 && keys[i][0] > u) i--
        const from = keys[i]
        const to = keys[(i + 1) % keys.length]
        const flight = (i + 1 < keys.length ? to[0] : loop + to[0]) - from[0]
        const f = (u - from[0]) / flight
        const height = lerp(from[3] ?? BALL_RADIUS, to[3] ?? BALL_RADIUS, f)
        return [lerp(from[1], to[1], f), height + (GRAVITY / 2) * f * (1 - f) * flight * flight, lerp(from[2], to[2], f)]
    }
}

function footMotion(keys: FootKey[], animation: DrillAnimation, ball: Motion["ball"]) {
    const { loop, travel } = animation
    const speed = travel / loop
    const fixed = keys.map((key): number[] => {
        if (key[1] !== "sole") return key as number[]
        const [t, , along, turn, lift, side] = key
        const [x, , z] = ball ? ball(t) : [0, 0, 0]
        return [t, ...ankleOnBall(x, z, along, turn, lift, side), turn, lift]
    })
    const curve = loopingCurve(fixed, loop, [], [0, 0, travel])

    return (t: number): FootPose => {
        const { values, key } = curve(t)
        const [x, y, z, turn, lift] = values
        const from = keys[key]
        const to = keys[(key + 1) % keys.length]
        // Between two "sole" keys the foot rides the ball, so it can't drift off it.
        if (ball && from[1] === "sole" && to[1] === "sole" && to[0] > from[0]) {
            const f = (wrap(t, loop) - from[0]) / (to[0] - from[0])
            const [bx, , bz] = ball(t)
            const on = ankleOnBall(bx, bz, lerp(from[2], to[2], f), turn, lift, lerp(from[5], to[5], f))
            return { x: on[0], y: on[1], z: on[2], turn, lift }
        }
        return { x, y, z: z - speed * t, turn, lift }
    }
}

export function buildMotion(animation: DrillAnimation): Motion {
    const { loop } = animation
    const ball = ballMotion(animation)
    const right = footMotion(animation.right_foot, animation, ball)
    const left = animation.left_foot
        ? footMotion(animation.left_foot, animation, ball)
        : (t: number): FootPose => {
              const other = right(t - loop / 2)
              return { ...other, x: -other.x, turn: -other.turn }
          }
    const body = loopingCurve(animation.body, loop)

    return {
        loop,
        speed: animation.travel / loop,
        inAir: animation.in_air,
        ball,
        foot: (side, t) => (side < 0 ? right(t) : left(t)),
        body: (t) => {
            const [x, y, z, turn, sideLean, forwardLean] = body(t).values
            return { x, y, z, turn, sideLean, forwardLean }
        },
        touches: (animation.touches ?? []).map(([t, foot]) => ({ t, side: foot === "L" ? 1 : -1 })),
    }
}
