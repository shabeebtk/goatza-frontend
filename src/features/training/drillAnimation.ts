/**
 * A 3D drill animation: the movement of one loop, as data.
 *
 * The server's half is `apps/training/animation.py`, which holds the full
 * description of every field and checks a row before it is saved. This schema
 * checks it again on arrival: a row this version of the app cannot draw (a
 * newer `v`, an unknown prop, a broken key) becomes `null`, and the media player
 * shows the exercise's other media or its thumbnail instead.
 *
 * Metres and seconds. The player faces +z, his right side is -x.
 *
 * `v: 1` is feet, hips, a ball and cones. `v: 2` adds the kit: props, hands,
 * lying down, a ball that rolls and flies, other players, the camera's frame.
 */

import { z } from "zod"

const n = z.number()
/** `n` numbers, or up to `most`. */
const row = (least: number, most = least) => z.array(n).min(least).max(most)

/** `[t, x, y, z, turn, lift, roll?]`, or `[t, "sole", along, turn, lift, side]` with the sole on the ball. */
const footKeySchema = z.union([row(6, 7), z.tuple([n, z.literal("sole"), n, n, n, n])])
export type FootKey = z.infer<typeof footKeySchema>

/** `[t, x, y, z]` in the hall, `[t, "body", x, y, z]` from the middle of the chest, or `[t, "free"]`. */
const handKeySchema = z.union([row(4), z.tuple([n, z.literal("body"), n, n, n]), z.tuple([n, z.literal("free")])])
export type HandKey = z.infer<typeof handKeySchema>

/**
 * `[t, x, z]` on the turf, `[t, x, z, y]` in the air, `[t, "hands"]` in his hands
 * (`[t, "hands", 1]`: in those of the first of `others`), or `[t, "gone"]`: out of
 * the picture until the next key.
 */
const ballKeySchema = z.union([row(3, 4), z.tuple([n, z.enum(["hands", "gone"])]), z.tuple([n, z.literal("hands"), n.int().min(1).max(3)])])
export type BallKey = z.infer<typeof ballKeySchema>

/** The other limb does the same: at the same moment, or half a loop later. */
const mirrored = z.enum(["same", "alternate"])

export const DRILL_VIEWS = ["front", "side", "back", "top"] as const
export type DrillView = (typeof DRILL_VIEWS)[number]

export const PROP_COLOURS = ["white", "black", "grey", "green", "orange", "yellow", "red", "blue", "wood"] as const
export type PropColour = (typeof PROP_COLOURS)[number]

export const PROP_TYPES = [
    // on the pitch
    "cone", "tall_cone", "pole", "flag", "hurdle", "ladder", "ring", "goal", "wall", "dummy", "ball",
    // in the gym
    "box", "bench", "mat", "dumbbell", "barbell", "kettlebell", "medicine_ball", "pullup_bar",
    // drawn between two points every frame
    "band", "skipping_rope",
    // anything else: plain shapes
    "block", "cylinder", "sphere", "rod",
    // drawn on the turf
    "line", "circle", "zone",
] as const
export type PropType = (typeof PROP_TYPES)[number]

export const HOLDS = ["right_hand", "left_hand", "hands", "shoulders", "chest", "hips", "right_foot", "left_foot"] as const
export type Hold = (typeof HOLDS)[number]

const point = row(2, 3)
const anchor = z.union([row(3), z.enum(HOLDS)])
export type Anchor = z.infer<typeof anchor>
const metres = n.min(0.005).max(15).optional()

const propSchema = z.object({
    type: z.enum(PROP_TYPES),
    /** `[x, z]` or `[x, y, z]`; from the holder when it is held. */
    at: point.optional(),
    turn: n.optional(),
    tilt: n.optional(),
    roll: n.optional(),
    colour: z.enum(PROP_COLOURS).optional(),
    width: metres,
    height: metres,
    depth: metres,
    length: metres,
    radius: metres,
    gap: metres,
    count: n.int().min(1).max(40).optional(),
    points: z.array(point).min(2).max(40).optional(),
    dashed: z.boolean().optional(),
    arrow: z.boolean().optional(),
    from: anchor.optional(),
    to: anchor.optional(),
    /** The rope's turns in one loop. */
    turns: n.min(0.5).max(60).optional(),
    repeat: z.object({ count: n.int().min(1).max(40), step: point }).optional(),
    hold: z.enum(HOLDS).optional(),
    /** `[t, x, y, z, turn?, tilt?, roll?]`: it moves. */
    keys: z.array(row(4, 7)).min(2).optional(),
})
export type DrillProp = z.infer<typeof propSchema>

const TOUCHES = ["R", "L", "right_thigh", "left_thigh", "head", "chest", "right_hand", "left_hand", "bounce"] as const
export type Touch = (typeof TOUCHES)[number]

const elbows = z.enum(["auto", "out", "back", "down", "up"])
const look = z.union([z.enum(["ball", "ahead"]), row(3)])

/** What any player in the picture can have. */
const figure = {
    /** Left out: the right foot, mirrored, half a loop later. */
    left_foot: z.union([z.array(footKeySchema).min(2), mirrored]).nullish(),
    /** Left out: his arms balance his legs by themselves. */
    right_hand: z.array(handKeySchema).min(2).nullish(),
    left_hand: z.union([z.array(handKeySchema).min(2), mirrored]).nullish(),
    elbows: elbows.nullish(),
    look: look.nullish(),
}

/** `[t, x, y, z, turn, sideLean, forwardLean, twist?, hipPitch?, hipRoll?]` */
const bodySchema = z.array(row(7, 10)).min(2)

const otherSchema = z.object({
    ...figure,
    at: row(2),
    turn: n.optional(),
    right_foot: z.array(footKeySchema).min(2).nullish(),
    body: bodySchema.nullish(),
})
export type DrillOther = z.infer<typeof otherSchema>

const shot = { at: row(3).optional(), fit: row(2).optional() }

export const drillAnimationSchema = z.object({
    ...figure,
    v: z.union([z.literal(1), z.literal(2)]),
    /** Seconds in one loop. */
    loop: n.min(0.2).max(30),
    /** The camera it opens on. */
    view: z.enum(DRILL_VIEWS).catch("front"),
    right_foot: z.array(footKeySchema).min(2),
    body: bodySchema,
    ball: z.array(ballKeySchema).min(2).nullish(),
    /** `v: 1` only: the ball flies between every two keys. In `v: 2` each key says so itself. */
    in_air: z.boolean().catch(false).default(false),
    /** Where something meets the ball: it may change direction sharply there. */
    touches: z.array(z.tuple([n, z.enum(TOUCHES)])).nullish(),
    path_from: n.nullish(),
    /** Metres per loop, forward or `[x, z]`: the ground moves under him. */
    travel: z.union([n, row(2)]).catch(0).default(0),
    /** `v: 1`; in `v: 2` cones are props like any other. */
    cones: z.enum(["square", "line"]).nullish().catch(null),
    props: z.array(propSchema).max(40).nullish(),
    others: z.array(otherSchema).max(3).nullish(),
    /**
     * What the picture is centred on and the metres that must fit, `[wide, high]`;
     * `side` = the same for the side view, when the drill is long. `follow`: it goes with him.
     */
    camera: z.object({ ...shot, side: z.object(shot).optional(), follow: z.boolean().optional() }).nullish(),
})
export type DrillAnimation = z.infer<typeof drillAnimationSchema>
