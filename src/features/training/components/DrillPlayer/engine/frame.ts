/**
 * What the picture is centred on, how many metres must fit, and how big the hall
 * has to be for that. Without a `camera` in the data it is one player, whole.
 */

import type { DrillAnimation } from "../../../drillAnimation"
import { lerp, type Vec3 } from "./motion"

export type Shot = { centre: Vec3; width: number; height: number }
export type Frame = Shot & {
    /** The frame seen from `around` (radians, 0 = from the front): a long drill needs another one from the side. */
    from: (around: number) => Shot
    /** The picture goes where he goes. */
    follow: boolean
    /** Metres from the middle to the wall. */
    hall: number
}

const SMALL_HALL = 8.6
const BIG_HALL = 17
/** More than this can't be seen whole from inside the small hall. */
const SMALL_PICTURE = 3
const SMALL_REACH = 5.6

type Data = { at?: number[]; fit?: number[] } | null | undefined
const read = (data: Data, other: Shot): Shot => ({
    centre: data?.at ? [data.at[0], data.at[1], data.at[2]] : other.centre,
    width: data?.fit?.[0] ?? other.width,
    height: data?.fit?.[1] ?? other.height,
})

/** Every place on the ground something stands or goes. */
function places({ body, ball, others, props }: DrillAnimation): number[][] {
    const flat = (p: number[]) => [p[0], p[p.length - 1]]
    return [
        ...body.map(([, x, , z]) => [x, z]),
        ...(ball ?? []).flatMap((key) => (typeof key[1] === "number" ? [[key[1], key[2] as number]] : [])),
        ...(others ?? []).map((other) => other.at),
        ...(props ?? []).flatMap(({ at, repeat }) => {
            if (!at) return []
            const [x, z] = flat(at)
            const [dx, dz] = repeat ? flat(repeat.step) : [0, 0]
            const last = (repeat?.count ?? 1) - 1
            return [[x, z], [x + dx * last, z + dz * last]]
        }),
    ]
}

export function frameOf(animation: DrillAnimation): Frame {
    const { camera, v, travel } = animation
    const main = read(camera, { centre: [0, 0.86, 0.12], width: 2.25, height: 1.95 })
    const side = read(camera?.side, main)
    const wide = Math.max(main.width, main.height, side.width, side.height) > SMALL_PICTURE
    const far = travel === 0 && places(animation).some(([x, z]) => Math.hypot(x, z) > SMALL_REACH)
    return {
        ...main,
        from(around) {
            const f = Math.sin(around) ** 2
            return {
                centre: [0, 1, 2].map((i) => lerp(main.centre[i], side.centre[i], f)) as Vec3,
                width: lerp(main.width, side.width, f),
                height: lerp(main.height, side.height, f),
            }
        },
        follow: camera?.follow ?? false,
        hall: v === 2 && (wide || far) ? BIG_HALL : SMALL_HALL,
    }
}
