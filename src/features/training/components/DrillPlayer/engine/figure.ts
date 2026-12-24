/**
 * Movement → a posed skeleton: joints, the way the chest, the hips and the head
 * face, and where a held thing sits. `body.ts` puts a skin on it; props and the
 * ball ask it where a hand is. Vector maths only, so it is tested in node.
 *
 * `v: 1` drills are posed exactly as they were approved. `v: 2` (`free`) may
 * turn right round, lie down, look elsewhere and place the hands.
 */

import { Euler, Matrix4, Quaternion, Vector3 } from "three"

import type { DrillAnimation, Hold, Touch } from "../../../drillAnimation"
import { buildFigure, buildMotion, clamp, lerp, smooth, type FigureMotion, type Motion, type Side, type Vec3 } from "./motion"

export const THIGH = 0.44
export const SHIN = 0.44
export const UPPER_ARM = 0.285
export const FOREARM = 0.255
export const HIP_HALF = 0.092

/** Yaw, then pitch, then roll. */
export const turned = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, "YXZ"))
export const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)

export type Limb = {
    from: Vector3
    joint: Vector3
    end: Vector3
    /** The axis it bends around. */
    hinge: Vector3
    /** 0 straight, 1 fully bent. */
    bent: number
}
export type Pose = { at: Vector3; turn: Quaternion }

export type Skeleton = {
    hips: Pose
    chest: Pose
    neck: Vector3
    head: Pose
    legs: Record<Side, Limb>
    arms: Record<Side, Limb>
    boots: Record<Side, Pose>
    hands: Record<Side, Pose>
}

/** Two bones from `from` towards `target`, bending towards `pole`. */
export function reach(from: Vector3, target: Vector3, pole: Vector3, first: number, second: number): Limb {
    const along = target.clone().sub(from)
    const d = clamp(along.length(), 0.12, first + second - 0.004)
    along.normalize()
    const end = from.clone().addScaledVector(along, d)
    const out = pole.clone().addScaledVector(along, -pole.dot(along)).normalize()
    const a = (first * first - second * second + d * d) / (2 * d)
    const h = Math.sqrt(Math.max(0, first * first - a * a))
    const joint = from.clone().addScaledVector(along, a).addScaledVector(out, h)
    return { from, joint, end, hinge: vec().crossVectors(along, out).normalize(), bent: h / first }
}

function trunk(motion: FigureMotion, t: number) {
    const body = motion.body(t)
    const at = vec(body.x, body.y, body.z)
    const hipTurn = turned(body.hipPitch ?? body.forwardLean * 0.35, body.turn, body.hipRoll ?? body.sideLean * 0.45)
    // Juggling turns the chest against the hips; everything else takes it along.
    const yaw = motion.free ? body.turn + body.twist : body.turn * (motion.juggling ? -0.5 : 0.55)
    const chestTurn = turned(body.forwardLean, yaw, body.sideLean)
    const chest = at.clone().add(vec(0, 0.3, 0).applyQuaternion(hipTurn.clone().slerp(chestTurn, 0.5)))
    const neck = chest.clone().add(vec(0, 0.205, 0).applyQuaternion(chestTurn))
    return { body, yaw, hips: { at, turn: hipTurn }, chest: { at: chest, turn: chestTurn }, neck }
}
type Trunk = ReturnType<typeof trunk>

function headPose(motion: FigureMotion, { body, yaw, chest, neck }: Trunk, ball: Vector3 | null): Pose {
    let turn: Quaternion
    if (!motion.free) {
        // He looks at the ball, or ahead when there is none.
        const look = ball ? ball.clone().sub(neck) : vec(0, -0.1, 1)
        const down = ball ? clamp(0.42 * Math.atan2(-look.y + 0.12, Math.max(0.3, look.z)), -0.3, 0.56) : 0.05 + body.forwardLean * 0.4
        const aside = clamp(Math.atan2(look.x, Math.max(0.5, look.z + 0.4)), -0.55, 0.55) * 0.8
        turn = turned(down, aside, body.sideLean * 0.3)
    } else {
        // Beyond a lean he can hold his head up from, it goes with the chest.
        const pitch = body.forwardLean - clamp(body.forwardLean, -0.7, 0.7)
        const roll = body.sideLean - clamp(body.sideLean, -0.6, 0.6)
        const lying = smooth((Math.abs(pitch) + Math.abs(roll)) * 3)
        const target = Array.isArray(motion.look) ? vec(...motion.look) : motion.look === "ball" ? ball : null
        let down = 0.05 + clamp(body.forwardLean, -0.7, 0.7) * 0.4
        let aside = 0
        if (target) {
            const look = target.clone().sub(neck).applyQuaternion(turned(0, -yaw, 0))
            const flat = Math.max(0.3, Math.hypot(look.x, look.z))
            down = lerp(clamp(0.5 * Math.atan2(-look.y + 0.12, flat), -0.6, 0.56), down, lying)
            aside = clamp(Math.atan2(look.x, look.z), -1.1, 1.1) * 0.8 * (1 - lying)
        }
        turn = turned(down + pitch, yaw + aside, (body.sideLean - roll) * 0.3 + roll)
    }
    const at = neck.clone().add(vec(0, 0.06, 0.008).applyQuaternion(chest.turn)).add(vec(0, 0.122, 0.022).applyQuaternion(turn))
    return { at, turn }
}

const BENDS: Record<FigureMotion["elbows"], (side: Side) => Vector3> = {
    auto: (side) => vec(side * 0.7, -0.3, -0.8),
    out: (side) => vec(side, -0.25, -0.15),
    back: (side) => vec(side * 0.2, -0.45, -1),
    down: () => vec(0, -1, 0),
    up: () => vec(0, 1, 0),
}

function legPose(motion: FigureMotion, { body, hips }: Trunk, side: Side, t: number) {
    const foot = motion.foot(side, t)
    const hip = hips.at.clone().add(vec(side * HIP_HALF, -0.035, 0).applyQuaternion(hips.turn))
    const knee = motion.free
        ? vec(Math.sin((foot.turn - body.turn) * 0.5) + side * 0.12, 0.1, 1).applyQuaternion(hips.turn)
        : vec(Math.sin(body.turn * 0.6 + foot.turn * 0.5) + side * 0.12, 0.1, 1)
    const leg = reach(hip, vec(foot.x, foot.y, foot.z), knee, THIGH, SHIN)
    return { leg, boot: { at: leg.end, turn: turned(-foot.lift, foot.turn, foot.roll) } }
}

const basis = new Matrix4()

function armPose(motion: FigureMotion, { body, yaw, chest }: Trunk, side: Side, t: number) {
    const foot = motion.foot(side, t)
    const other = motion.foot(side === 1 ? -1 : 1, t)
    const inChest = (v: Vector3) => v.applyQuaternion(chest.turn).add(chest.at)

    // The arms balance the legs: each swings with the opposite foot.
    const wide = motion.juggling ? 0.05 : 0
    const ahead = motion.free
        ? (other.x - foot.x) * Math.sin(body.turn) + (other.z - foot.z) * Math.cos(body.turn)
        : other.z - foot.z
    const swing = clamp(ahead * 0.5 + (other.y - foot.y) * 0.35, -0.2, 0.2)
    const easy = () => inChest(vec(side * (0.37 + wide + 0.15 * Math.abs(body.sideLean)), -0.265 + wide + Math.abs(swing) * 0.25, 0.11 + swing))

    const placed = motion.hand(side, t)
    const aim = ({ on, at }: { on: "hall" | "body" | "free"; at: Vec3 }) =>
        on === "free" ? easy() : on === "body" ? inChest(vec(...at)) : vec(...at)
    const wrist = placed ? aim(placed.from).lerp(aim(placed.to), placed.mix) : easy()

    const shoulder = inChest(vec(side * 0.166, 0.112, -0.008))
    const bend = placed ? motion.elbows : "auto"
    const pole = BENDS[bend](side)
    if (bend !== "down" && bend !== "up") pole.applyQuaternion(chest.turn)
    const arm = reach(shoulder, wrist, pole, UPPER_ARM, FOREARM)

    // The hand goes on from the forearm, its back outwards.
    const z = arm.end.clone().sub(arm.joint).normalize()
    const y = vec(side * 0.85, 0.45, 0)
    if (motion.free) y.applyQuaternion(turned(clamp(body.forwardLean, -0.7, 0.7) * 0.5, yaw, 0))
    z.add(motion.free ? vec(0, 0, 0.12).applyQuaternion(chest.turn) : vec(0, 0, 0.12)).normalize()
    // On the floor it lies flat, the fingers pointing where his head does.
    const flat = placed && motion.free ? smooth((0.16 - arm.end.y) / 0.08) * (placed.from.on === "hall" || placed.to.on === "hall" ? 1 : 0) : 0
    if (flat) {
        const forward = arm.end.clone().sub(arm.joint).setY(0)
        if (forward.length() < FOREARM * 0.6) forward.copy(vec(0, 1, 0).applyQuaternion(chest.turn)).setY(0)
        if (forward.length() < 0.3) forward.copy(vec(0, 0, 1).applyQuaternion(chest.turn)).setY(0)
        z.lerp(forward.normalize(), flat).normalize()
        y.normalize().lerp(vec(0, 1, 0), flat)
    }
    y.addScaledVector(z, -y.dot(z)).normalize()
    const turn = new Quaternion().setFromRotationMatrix(basis.makeBasis(vec().crossVectors(y, z), y, z))
    return { arm, hand: { at: arm.end, turn } }
}

/** `ball` is where the ball is, in his own space. */
export function poseSkeleton(motion: FigureMotion, t: number, ball: Vector3 | null): Skeleton {
    const middle = trunk(motion, t)
    const left = { ...legPose(motion, middle, 1, t), ...armPose(motion, middle, 1, t) }
    const right = { ...legPose(motion, middle, -1, t), ...armPose(motion, middle, -1, t) }
    return {
        hips: middle.hips,
        chest: middle.chest,
        neck: middle.neck,
        head: headPose(motion, middle, ball),
        legs: { 1: left.leg, [-1]: right.leg } as Record<Side, Limb>,
        arms: { 1: left.arm, [-1]: right.arm } as Record<Side, Limb>,
        boots: { 1: left.boot, [-1]: right.boot } as Record<Side, Pose>,
        hands: { 1: left.hand, [-1]: right.hand } as Record<Side, Pose>,
    }
}

const palm = ({ at, turn }: Pose) => at.clone().add(vec(0, -0.03, 0.075).applyQuaternion(turn))

/** Where a held thing sits, and which way it lies. Its long side is x. */
export function holdPose(skeleton: Skeleton, hold: Hold): Pose {
    const { hands, chest, hips, boots } = skeleton
    switch (hold) {
        case "right_hand":
            return { at: palm(hands[-1]), turn: hands[-1].turn }
        case "left_hand":
            return { at: palm(hands[1]), turn: hands[1].turn }
        case "hands": {
            const right = palm(hands[-1])
            const left = palm(hands[1])
            const x = left.clone().sub(right).normalize()
            const z = vec(0, 0, 1).applyQuaternion(chest.turn)
            z.addScaledVector(x, -z.dot(x)).normalize()
            return {
                at: right.lerp(left, 0.5),
                turn: new Quaternion().setFromRotationMatrix(basis.makeBasis(x, vec().crossVectors(z, x), z)),
            }
        }
        case "shoulders":
            return { at: chest.at.clone().add(vec(0, 0.175, -0.115).applyQuaternion(chest.turn)), turn: chest.turn }
        case "chest":
            return { at: chest.at.clone().add(vec(0, 0.09, 0.15).applyQuaternion(chest.turn)), turn: chest.turn }
        case "hips":
            return { at: hips.at.clone().add(vec(0, 0.02, 0.14).applyQuaternion(hips.turn)), turn: hips.turn }
        case "right_foot":
            return boots[-1]
        case "left_foot":
            return boots[1]
    }
}

/** The part of him that meets the ball, for the mark on it. Null for the turf, a wall or a post. */
export function touchPoint(skeleton: Skeleton, by: Touch): Vector3 | null {
    const side: Side = by === "L" || by.startsWith("left") ? 1 : -1
    if (by === "bounce") return null
    if (by === "head") return skeleton.head.at.clone().add(vec(0, 0.04, 0.03).applyQuaternion(skeleton.head.turn))
    if (by === "chest") return skeleton.chest.at.clone().add(vec(0, 0.06, 0.05).applyQuaternion(skeleton.chest.turn))
    if (by.endsWith("thigh")) return skeleton.legs[side].from.clone().lerp(skeleton.legs[side].joint, 0.7)
    if (by.endsWith("hand")) return skeleton.hands[side].at
    const boot = skeleton.boots[side]
    return boot.at.clone().add(vec(0, -0.04, 0.08).applyQuaternion(boot.turn))
}

/* ---------- the whole drill ---------- */

export type Other = { motion: FigureMotion; at: [x: number, z: number]; turn: number }
export type Drill = { motion: Motion; others: Other[] }

export function buildDrill(animation: DrillAnimation): Drill {
    // First everybody without the ball: their arms are placed by keys, so they don't wait for it.
    const him = buildMotion({ ...animation, ball: null, touches: null })
    const others = (animation.others ?? []).map((other): Other => {
        const turn = other.turn ?? 0
        const [vx, vz] = him.velocity
        // The ground moves under him too, seen from his own side.
        const travel: [number, number] = [
            (vx * Math.cos(turn) - vz * Math.sin(turn)) * him.loop,
            (vx * Math.sin(turn) + vz * Math.cos(turn)) * him.loop,
        ]
        return {
            motion: buildFigure(other, { loop: him.loop, free: true, juggling: false, travel, ball: null }),
            at: [other.at[0], other.at[1]],
            turn,
        }
    })
    const held = (t: number, who: number): Vec3 => {
        const other = who ? others[who - 1] : undefined
        const his = other?.motion ?? him
        const middle = trunk(his, t)
        const at = palm(armPose(his, middle, 1, t).hand).lerp(palm(armPose(his, middle, -1, t).hand), 0.5)
        if (other) at.applyQuaternion(turned(0, other.turn, 0)).add(vec(other.at[0], 0, other.at[1]))
        return [at.x, at.y, at.z]
    }
    return { motion: buildMotion(animation, held), others }
}
