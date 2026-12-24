/**
 * A 3D drill animation: the movement of one loop, as data.
 *
 * The server's half is `apps/training/animation.py`, which holds the full
 * description of every field and checks a row before it is saved. This schema
 * checks it again on arrival: a row this version of the app cannot draw (a
 * newer `v`, a broken key) becomes `null`, and the media player shows the
 * exercise's other media or its thumbnail instead.
 *
 * Metres and seconds. The player faces +z, his right side is -x.
 */

import { z } from "zod"

const n = z.number()

/** `[t, x, y, z, turn, lift]`, or `[t, "sole", along, turn, lift, side]` with the sole on the ball. */
const footKeySchema = z.union([
    z.tuple([n, n, n, n, n, n]),
    z.tuple([n, z.literal("sole"), n, n, n, n]),
])
export type FootKey = z.infer<typeof footKeySchema>

export const DRILL_VIEWS = ["front", "side", "back", "top"] as const
export type DrillView = (typeof DRILL_VIEWS)[number]

export const drillAnimationSchema = z.object({
    v: z.literal(1),
    /** Seconds in one loop. */
    loop: n.min(0.2).max(30),
    /** The camera it opens on. */
    view: z.enum(DRILL_VIEWS).catch("front"),
    right_foot: z.array(footKeySchema).min(2),
    /** Left out: the right foot, mirrored, half a loop later. */
    left_foot: z.array(footKeySchema).min(2).nullish(),
    /** `[t, x, y, z, turn, sideLean, forwardLean]` */
    body: z.array(z.tuple([n, n, n, n, n, n, n])).min(2),
    /** `[t, x, z]` on the turf, `[t, x, z, y]` when `in_air`. */
    ball: z.array(z.array(n).min(3).max(4)).min(2).nullish(),
    in_air: z.boolean().catch(false).default(false),
    touches: z.array(z.tuple([n, z.enum(["R", "L"])])).nullish(),
    path_from: n.nullish(),
    /** Metres forward per loop: the ground moves under him. */
    travel: n.catch(0).default(0),
    cones: z.enum(["square", "line"]).nullish().catch(null),
})
export type DrillAnimation = z.infer<typeof drillAnimationSchema>
