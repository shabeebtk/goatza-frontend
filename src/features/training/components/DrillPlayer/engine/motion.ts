/**
 * Movement data → where everything is at a given moment. Pure maths: no
 * three.js, no DOM, so it is tested in node.
 *
 * The feet are ANKLE positions, the hands are WRISTS. The ball rolls, flies
 * under real gravity, or sits in his hands. Everything loops, and nothing here
 * ever "integrates": any moment can be asked for in any order.
 */

import type { BallKey, DrillAnimation, DrillOther, FootKey, HandKey, Touch } from "../../../drillAnimation"

export type Side = 1 | -1 // 1 = his left (+x), -1 = his right
export type Vec3 = [x: number, y: number, z: number]
export type FootPose = { x: number; y: number; z: number; turn: number; lift: number; roll: number }
export type BodyPose = {
    x: number
    y: number
    z: number
    turn: number
    sideLean: number
    forwardLean: number
    /** The chest against the hips. */
    twist: number
    /** The hips' own lean; null = they take a share of the chest's. */
    hipPitch: number | null
    hipRoll: number | null
}
/** Where a wrist goes: a point in the hall, a point from the middle of his chest, or wherever it likes. */
export type Aim = { on: "hall" | "body" | "free"; at: Vec3 }
/** Between two aims of a different kind the hand moves from one to the other: `mix` 0 to 1. */
export type HandPose = { from: Aim; to: Aim; mix: number }

/** One player's movement, in his own space. */
export type FigureMotion = {
    loop: number
    /** `v: 2`: he may turn right round, lie down, and look where he likes. */
    free: boolean
    /** Juggling in `v: 1`: the chest turns against the hips and the arms are wide. */
    juggling: boolean
    foot: (side: Side, t: number) => FootPose
    body: (t: number) => BodyPose
    /** null = the arm swings by itself. */
    hand: (side: Side, t: number) => HandPose | null
    elbows: "auto" | "out" | "back" | "down" | "up"
    look: "ball" | "ahead" | Vec3
}

export type Motion = FigureMotion & {
    /** Metres a second the ground moves back under him. */
    velocity: [x: number, z: number]
    ball: ((t: number) => Vec3) | null
    /** False while the ball is out of the picture. */
    ballShown: (t: number) => boolean
    /** True while somebody holds it. */
    ballHeld: (t: number) => boolean
    /** The ball is off the turf between two keys at this moment. */
    airborne: (t: number) => boolean
    /** Any part of the loop. */
    flies: boolean
    touches: { t: number; by: Touch }[]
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
 * a touch. `advance` is how far each value moves on per loop. At a `still` key it
 * comes to rest.
 */
export function loopingCurve(
    keys: number[][],
    loop: number,
    breaks: number[] = [],
    advance: number[] = [],
    still?: boolean[]
): Curve {
    const count = keys.length
    const width = keys[0].length - 1
    const at = (i: number) => ((i % count) + count) % count
    const time = (i: number) => keys[at(i)][0] + loop * Math.floor(i / count)
    const value = (i: number, d: number) => keys[at(i)][d + 1] + (advance[d] ?? 0) * Math.floor(i / count)
    const slope = (i: number, d: number) => (value(i + 1, d) - value(i, d)) / (time(i + 1) - time(i))
    const sharp = keys.map((key) => breaks.some((b) => Math.abs(b - key[0]) < 2e-3))

    const tangent = (i: number, d: number, leaving: boolean) => {
        if (still?.[at(i)]) return 0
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

/** The key a moment falls after, and how far it is towards the next one. */
function between(keys: { t: number }[], loop: number, t: number) {
    const u = wrap(t, loop)
    let i = keys.length - 1
    while (i >= 0 && keys[i].t > u) i--
    const from = i < 0 ? keys.length - 1 : i
    const to = (from + 1) % keys.length
    const start = i < 0 ? keys[from].t - loop : keys[from].t
    const end = i < 0 ? keys[to].t : from + 1 < keys.length ? keys[to].t : loop + keys[to].t
    return { from, to, f: (u - start) / (end - start), seconds: end - start }
}

const fly = (from: Vec3, to: Vec3, f: number, seconds: number): Vec3 => [
    lerp(from[0], to[0], f),
    lerp(from[1], to[1], f) + (GRAVITY / 2) * f * (1 - f) * seconds * seconds,
    lerp(from[2], to[2], f),
]

type BallMotion = Pick<Motion, "ball" | "ballShown" | "ballHeld" | "airborne" | "flies">
/** Where a ball in somebody's hands is: `who` 0 is him, 1 the first of the others. */
export type Held = (t: number, who: number) => Vec3

function ballMotion(animation: DrillAnimation, held: Held): BallMotion {
    const { loop } = animation
    const always = animation.v === 1 && animation.in_air
    type Key = { t: number; kind: "hands" | "gone" | "air" | "turf"; at: Vec3; who: number }
    const keys: Key[] = []
    for (const key of (animation.ball ?? []) as BallKey[]) {
        const t = key[0]
        if (key[1] === "hands") {
            const who = (key[2] as number | undefined) ?? 0
            keys.push({ t, kind: "hands", at: held(t, who), who })
        } else if (key[1] === "gone") {
            keys.push({ t, kind: "gone", at: keys[keys.length - 1]?.at ?? [0, BALL_RADIUS, 0], who: 0 })
        } else {
            const [, x, z, y] = key as number[]
            keys.push({ t, kind: always || y !== undefined ? "air" : "turf", at: [x, y ?? BALL_RADIUS, z], who: 0 })
        }
    }
    if (!keys.length) return { ball: null, ballShown: () => false, ballHeld: () => false, airborne: () => false, flies: false }

    /** From one key to the next it is held, rolls, or flies. */
    const legs = keys.map((key, i) => {
        const next = keys[(i + 1) % keys.length]
        if (key.kind === "gone") return "gone"
        if (key.kind === "hands" && (next.kind === "gone" || (next.kind === "hands" && next.who === key.who))) return "hands"
        return key.kind !== "turf" || next.kind === "air" || next.kind === "hands" ? "fly" : "roll"
    })
    const breaks = (animation.touches ?? []).map(([t]) => t)
    keys.forEach((key, i) => {
        if (legs[i] !== "roll" || legs[(i + keys.length - 1) % keys.length] !== "roll") breaks.push(key.t)
    })
    const curve = loopingCurve(keys.map(({ t, at }) => [t, at[0], at[2]]), loop, breaks)

    return {
        flies: legs.includes("fly"),
        ballShown: (t) => legs[between(keys, loop, t).from] !== "gone",
        ballHeld: (t) => legs[between(keys, loop, t).from] === "hands",
        airborne: (t) => legs[between(keys, loop, t).from] === "fly",
        ball: (t) => {
            const { from, to, f, seconds } = between(keys, loop, t)
            if (legs[from] === "gone") return keys[from].at
            if (legs[from] === "hands") return held(t, keys[from].who)
            if (legs[from] === "fly") return fly(keys[from].at, keys[to].at, f, seconds)
            const [x, z] = curve(t).values
            return [x, BALL_RADIUS, z]
        },
    }
}

type Travel = [x: number, z: number]

function footMotion(keys: FootKey[], loop: number, travel: Travel, ball: Motion["ball"]) {
    const fixed = keys.map((key): number[] => {
        if (key[1] !== "sole") {
            const numbers = key as number[]
            return numbers.length === 7 ? numbers : [...numbers, 0]
        }
        const [t, , along, turn, lift, side] = key as Extract<FootKey, [number, "sole", ...number[]]>
        const [x, , z] = ball ? ball(t) : [0, 0, 0]
        return [t, ...ankleOnBall(x, z, along, turn, lift, side), turn, lift, 0]
    })
    const curve = loopingCurve(fixed, loop, [], [travel[0], 0, travel[1]])

    return (t: number): FootPose => {
        const { values, key } = curve(t)
        const [x, y, z, turn, lift, roll] = values
        const from = keys[key]
        const to = keys[(key + 1) % keys.length]
        // Between two "sole" keys the foot rides the ball, so it can't drift off it.
        if (ball && from[1] === "sole" && to[1] === "sole" && to[0] > from[0]) {
            const f = (wrap(t, loop) - from[0]) / (to[0] - from[0])
            const [bx, , bz] = ball(t)
            const on = ankleOnBall(bx, bz, lerp(from[2], to[2], f), turn, lift, lerp(from[5] as number, to[5] as number, f))
            return { x: on[0], y: on[1], z: on[2], turn, lift, roll }
        }
        return { x: x - (travel[0] / loop) * t, y, z: z - (travel[1] / loop) * t, turn, lift, roll }
    }
}

function handMotion(keys: HandKey[], loop: number): (t: number) => HandPose {
    const aims = keys.map((key): { t: number; aim: Aim } => {
        if (key[1] === "free") return { t: key[0], aim: { on: "free", at: [0, 0, 0] } }
        const [x, y, z] = (key[1] === "body" ? key.slice(2) : key.slice(1)) as number[]
        return { t: key[0], aim: { on: key[1] === "body" ? "body" : "hall", at: [x, y, z] } }
    })
    const other = (i: number, by: number) => aims[(i + by + aims.length) % aims.length].aim.on
    const curve = loopingCurve(
        aims.map(({ t, aim }) => [t, ...aim.at]),
        loop,
        [],
        [],
        aims.map(({ aim }, i) => other(i, -1) !== aim.on || other(i, 1) !== aim.on)
    )
    return (t) => {
        const { from, to, f } = between(aims, loop, t)
        const a = aims[from].aim
        const b = aims[to].aim
        if (a.on !== b.on) return { from: a, to: b, mix: smooth(f) }
        const aim: Aim = { on: a.on, at: curve(t).values as Vec3 }
        return { from: aim, to: aim, mix: 0 }
    }
}

const mirrorFoot = (foot: FootPose): FootPose => ({ ...foot, x: -foot.x, turn: -foot.turn, roll: -foot.roll })
const mirrorAim = ({ on, at }: Aim): Aim => ({ on, at: [-at[0], at[1], at[2]] })
const mirrorHand = ({ from, to, mix }: HandPose): HandPose => ({ from: mirrorAim(from), to: mirrorAim(to), mix })

type FigureData = Omit<DrillOther, "at" | "turn">

/** Someone with nothing to do stands easy. */
const STANDING = (loop: number) => ({
    foot: [[0, -0.12, 0.107, 0, -0.12, 0], [loop / 2, -0.12, 0.107, 0, -0.12, 0]] as FootKey[],
    body: [[0, 0, 0.945, 0, 0, 0, 0.05], [loop / 2, 0, 0.94, 0, 0, 0, 0.06]],
})

export function buildFigure(
    data: FigureData,
    { loop, free, juggling, travel, ball }: { loop: number; free: boolean; juggling: boolean; travel: Travel; ball: Motion["ball"] }
): FigureMotion {
    const right = footMotion(data.right_foot ?? STANDING(loop).foot, loop, travel, ball)
    const left = Array.isArray(data.left_foot)
        ? footMotion(data.left_foot, loop, travel, ball)
        : data.left_foot === "same"
          ? (t: number) => mirrorFoot(right(t))
          : (t: number) => mirrorFoot(right(t - loop / 2))
    const rightHand = data.right_hand ? handMotion(data.right_hand, loop) : null
    const leftHand = Array.isArray(data.left_hand)
        ? handMotion(data.left_hand, loop)
        : data.left_hand && rightHand
          ? (t: number) => mirrorHand(rightHand(data.left_hand === "same" ? t : t - loop / 2))
          : null
    const body = loopingCurve(data.body ?? STANDING(loop).body, loop)

    return {
        loop,
        free,
        juggling,
        foot: (side, t) => (side < 0 ? right(t) : left(t)),
        hand: (side, t) => (side < 0 ? rightHand : leftHand)?.(t) ?? null,
        body: (t) => {
            const [x, y, z, turn, sideLean, forwardLean, twist = 0, hipPitch = null, hipRoll = null] = body(t).values
            return { x, y, z, turn, sideLean, forwardLean, twist, hipPitch, hipRoll }
        },
        elbows: data.elbows ?? "auto",
        look: (data.look as FigureMotion["look"] | null) ?? "ball",
    }
}

/** `held` = where a ball in his hands is; it needs his arms, so it comes from figure.ts. */
export function buildMotion(animation: DrillAnimation, held: Held = () => [0, 1, 0.3]): Motion {
    const { loop, travel } = animation
    const ground: Travel = Array.isArray(travel) ? [travel[0], travel[1]] : [0, travel]
    const rolling = ballMotion(animation, held)
    const free = animation.v === 2

    return {
        ...buildFigure(animation, { loop, free, juggling: !free && animation.in_air, travel: ground, ball: rolling.ball }),
        ...rolling,
        velocity: [ground[0] / loop, ground[1] / loop],
        touches: (animation.touches ?? []).map(([t, by]) => ({ t, by })),
    }
}
