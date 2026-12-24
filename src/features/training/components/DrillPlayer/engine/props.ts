/**
 * Everything that can stand in a drill, by name: goals, walls, ladders, weights,
 * and plain shapes for whatever has no name. The data says which, where and how
 * big; nothing here knows about a particular drill.
 *
 * What stands still is baked into one mesh. What moves (`keys`), what somebody
 * holds (`hold`) and what is stretched between two points (`band`,
 * `skipping_rope`) gets a mesh of its own.
 *
 * A prop's own space: its middle is on the turf, it is open or flat towards -z
 * (towards a player who stands before it), a held one's long side is x.
 */

import {
    BoxGeometry,
    BufferGeometry,
    CapsuleGeometry,
    CylinderGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    LatheGeometry,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    MeshStandardMaterial,
    Quaternion,
    SphereGeometry,
    TorusGeometry,
    Vector2,
    Vector3,
    type Camera,
    type Object3D,
} from "three"

import type { Anchor, DrillAnimation, DrillProp, PropType } from "../../../drillAnimation"
import { PROP_PAINT } from "./brand"
import { holdPose, turned, vec, type Skeleton } from "./figure"
import { BALL_RADIUS, loopingCurve } from "./motion"
import { paint } from "./paint"
import { Solid, solidMaterial, type Coat } from "./solid"

type Colour = keyof typeof PROP_PAINT
const coat = (colour: Colour, roughness = 0.6): Coat => [PROP_PAINT[colour], roughness]

/** What a prop is when the data doesn't say. */
const DEFAULT_COLOUR: Partial<Record<PropType, Colour>> = {
    cone: "orange", tall_cone: "orange", pole: "yellow", flag: "red", hurdle: "yellow", ladder: "yellow", ring: "yellow",
    dummy: "yellow", wall: "grey", box: "wood", mat: "black", bench: "black", dumbbell: "black", barbell: "black",
    kettlebell: "black", medicine_ball: "black", pullup_bar: "grey", band: "green", skipping_rope: "white", block: "grey",
    cylinder: "grey", sphere: "grey", rod: "grey",
}
const FLAT: ReadonlySet<PropType> = new Set(["line", "circle"])
const UP = vec(0, 1, 0)

/* ---------- shapes ---------- */

const box = (s: Solid, [w, h, d]: [number, number, number], c: Coat, at: [number, number, number]) => {
    const g = new BoxGeometry(w, h, d)
    s.add(g, c, at)
    g.dispose()
}
const round = (s: Solid, points: [radius: number, height: number][], c: Coat, segments = 28) => {
    const g = new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), segments)
    s.add(g, c)
    g.dispose()
}
const ball = (s: Solid, radius: number, c: Coat, at: [number, number, number]) => {
    const g = new SphereGeometry(radius, 28, 20)
    s.add(g, c, at)
    g.dispose()
}
const rod = (s: Solid, from: Vector3, to: Vector3, radius: number, c: Coat) => {
    const along = to.clone().sub(from)
    const g = new CylinderGeometry(radius, radius, along.length(), 14)
    g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, along.normalize()))
    const middle = from.clone().lerp(to, 0.5)
    s.add(g, c, [middle.x, middle.y, middle.z])
    g.dispose()
}
/** A disc or a plate, its axis along x. */
const plate = (s: Solid, radius: number, thick: number, c: Coat, x: number) => rod(s, vec(x - thick / 2), vec(x + thick / 2), radius, c)

type Draw = (s: Solid, prop: DrillProp, c: Coat, held: boolean) => void

const DRAW: Partial<Record<PropType, Draw>> = {
    cone(s, { radius = 0.1, height = 0.055 }, c) {
        round(s, [[radius * 0.3, height], [radius * 0.36, height + 0.001], [radius * 0.95, 0.006], [radius, 0], [radius * 0.92, 0], [radius * 0.3, height * 0.9]], c)
    },
    tall_cone(s, { radius = 0.12, height = 0.32 }, c) {
        box(s, [radius * 2.3, 0.018, radius * 2.3], c, [0, 0.009, 0])
        round(s, [[radius * 0.88, 0.018], [radius * 0.2, height - 0.006], [radius * 0.12, height], [0, height]], c)
        round(s, [[radius * 0.6, height * 0.42], [radius * 0.43, height * 0.66]], coat("white"))
    },
    pole(s, { height = 1.6, radius = 0.014 }, c) {
        round(s, [[0.115, 0], [0.115, 0.018], [0.05, 0.036], [0, 0.036]], coat("black"))
        rod(s, vec(), vec(0, height), radius, c)
    },
    flag(s, { height = 1.5, width = 0.42 }, c) {
        rod(s, vec(), vec(0, height), 0.013, coat("white"))
        box(s, [width, width * 0.68, 0.006], c, [width / 2, height - width * 0.36, 0])
    },
    hurdle(s, { height = 0.3, width = 0.6 }, c) {
        rod(s, vec(-width / 2, height), vec(width / 2, height), 0.0125, c)
        for (const x of [-width / 2, width / 2]) {
            rod(s, vec(x, 0.012), vec(x, height), 0.0125, c)
            rod(s, vec(x, 0.012, -0.13), vec(x, 0.012, 0.13), 0.0125, c)
        }
    },
    ladder(s, { count = 8, gap = 0.42, width = 0.46 }, c) {
        const length = gap * count
        for (const x of [-width / 2, width / 2]) box(s, [0.03, 0.008, length + 0.03], coat("black"), [x, 0.012, length / 2])
        for (let i = 0; i <= count; i++) box(s, [width, 0.012, 0.035], c, [0, 0.018, i * gap])
    },
    ring(s, { radius = 0.28 }, c) {
        const g = new TorusGeometry(radius, 0.012, 10, 44)
        s.add(g, c, [0, 0.014, 0], [Math.PI / 2, 0, 0])
        g.dispose()
    },
    goal(s, { width = 3, height = 2, depth = height * 0.5 }) {
        const white = coat("white", 0.4)
        const grey = coat("grey")
        const r = Math.min(0.055, height * 0.028)
        const x = width / 2 + r
        rod(s, vec(-x, height + r), vec(x, height + r), r, white)
        for (const side of [-x, x]) {
            rod(s, vec(side), vec(side, height + r), r, white)
            ball(s, r, white, [side, height + r, 0])
            rod(s, vec(side, r * 0.6), vec(side, r * 0.6, depth), r * 0.6, grey)
            rod(s, vec(side, height, 0), vec(side, r * 0.6, depth), r * 0.5, grey)
        }
        rod(s, vec(-x, r * 0.6, depth), vec(x, r * 0.6, depth), r * 0.6, grey)
    },
    wall(s, { width = 2.4, height = 1 }, c) {
        const white = coat("white", 0.5)
        box(s, [width, height - 0.06, 0.05], c, [0, height / 2 + 0.01, 0.03])
        for (const y of [0.04, height]) box(s, [width + 0.08, 0.045, 0.07], white, [0, y, 0.03])
        for (const x of [-width / 2 - 0.02, width / 2 + 0.02]) box(s, [0.045, height, 0.07], white, [x, height / 2 + 0.02, 0.03])
        for (const x of [-width * 0.32, width * 0.32]) {
            rod(s, vec(x, height * 0.85, 0.06), vec(x, 0.015, height * 0.55), 0.018, coat("black"))
            rod(s, vec(x, 0.018, 0.05), vec(x, 0.018, height * 0.55), 0.018, coat("black"))
        }
    },
    dummy(s, { height = 1.75 }, c) {
        round(s, [[0.19, 0], [0.19, 0.02], [0.06, 0.05], [0, 0.05]], coat("black"))
        rod(s, vec(0, 0.03), vec(0, height * 0.42), 0.02, coat("black"))
        const body = new CapsuleGeometry(0.21, height * 0.3, 8, 26)
        body.scale(1, 1, 0.32)
        s.add(body, c, [0, height * 0.6, 0])
        body.dispose()
        const head = new SphereGeometry(0.105, 24, 18)
        head.scale(0.9, 1.15, 0.5)
        s.add(head, c, [0, height - 0.12, 0])
        head.dispose()
    },
    box(s, { width = 0.6, height = 0.45, depth = 0.5 }, c) {
        box(s, [width, height - 0.025, depth], c, [0, (height - 0.025) / 2, 0])
        box(s, [width + 0.012, 0.025, depth + 0.012], coat("black", 0.9), [0, height - 0.0125, 0])
    },
    bench(s, { length = 1.2, height = 0.43, width = 0.28 }, c) {
        box(s, [width, 0.07, length], c, [0, height - 0.035, 0])
        for (const z of [-length * 0.36, length * 0.36]) {
            box(s, [0.05, height - 0.07, 0.05], coat("grey"), [0, (height - 0.07) / 2, z])
            box(s, [width * 1.3, 0.04, 0.05], coat("grey"), [0, 0.02, z])
        }
    },
    mat(s, { length = 1.85, width = 0.66 }, c) {
        box(s, [width, 0.016, length], [c[0], 0.95], [0, 0.02, 0])
    },
    dumbbell(s, { length = 0.29, radius = 0.052 }, c) {
        plate(s, 0.014, length, coat("grey", 0.35), 0)
        for (const x of [-1, 1]) plate(s, radius, length * 0.24, c, x * length * 0.38)
    },
    barbell(s, { length = 1.9, radius = 0.2 }, c) {
        plate(s, 0.0135, length, coat("grey", 0.35), 0)
        for (const x of [-1, 1]) {
            plate(s, radius, 0.05, c, x * (length / 2 - 0.2))
            plate(s, radius * 0.4, 0.07, coat("green"), x * (length / 2 - 0.2))
            plate(s, 0.026, 0.22, coat("grey", 0.35), x * (length / 2 - 0.11))
        }
    },
    kettlebell(s, { radius = 0.095 }, c, held) {
        const start = s.size
        const handle = new TorusGeometry(radius * 0.62, 0.0145, 10, 30)
        handle.scale(1, 0.85, 1)
        s.add(handle, c, [0, -radius * 0.5, 0])
        handle.dispose()
        ball(s, radius, c, [0, -radius * 1.75, 0])
        rod(s, vec(-radius * 0.96, -radius * 1.75), vec(radius * 0.96, -radius * 1.75), radius * 0.45, coat("green"))
        // Held, the bell hangs on beyond the fingers; standing, it is under its handle.
        s.place(held ? new Matrix4().makeRotationX(-Math.PI / 2) : new Matrix4().makeTranslation(0, radius * 2.7, 0), start)
    },
    medicine_ball(s, { radius = 0.13 }, c, held) {
        const y = held ? 0 : radius
        ball(s, radius, c, [0, y, 0])
        for (const turn of [0, Math.PI / 2]) {
            const g = new TorusGeometry(radius * 0.985, radius * 0.06, 8, 40)
            s.add(g, coat("green"), [0, y, 0], [0, turn, 0])
            g.dispose()
        }
    },
    pullup_bar(s, { width = 1.2, height = 2.25 }, c) {
        const x = width / 2
        rod(s, vec(-x, height), vec(x, height), 0.0165, coat("black", 0.4))
        for (const side of [-x, x]) {
            rod(s, vec(side, 0.02), vec(side, height + 0.03), 0.028, c)
            rod(s, vec(side, 0.025, -0.5), vec(side, 0.025, 0.5), 0.025, c)
        }
    },
    block(s, { width = 0.5, height = 0.5, depth = 0.5 }, c) {
        box(s, [width, height, depth], c, [0, height / 2, 0])
    },
    cylinder(s, { radius = 0.2, height = 0.5 }, c) {
        round(s, [[0, 0], [radius, 0], [radius, height], [0, height]], c, 36)
    },
    sphere(s, { radius = 0.2 }, c, held) {
        ball(s, radius, c, [0, held ? 0 : radius, 0])
    },
    rod(s, { length = 1, radius = 0.014, from, to }, c, held) {
        if (Array.isArray(from) && Array.isArray(to)) rod(s, vec(...from), vec(...to), radius, c)
        else if (held) plate(s, radius, length, c, 0)
        else rod(s, vec(-length / 2, radius), vec(length / 2, radius), radius, c)
    },
    line(s, { points, width = 0.05, dashed, arrow }, c) {
        const path = (points ?? [[0, 0], [0, 1]]).map((p) => (p.length === 3 ? vec(p[0], p[1], p[2]) : vec(p[0], 0, p[1])))
        path.slice(1).forEach((to, i) => {
            const from = path[i]
            const along = to.clone().sub(from)
            const length = along.length()
            along.normalize()
            const last = arrow && i === path.length - 2
            const end = last ? Math.max(0, length - width * 3) : length
            const step = dashed ? width * 5 : end
            for (let at = 0; at < end - 1e-6; at += step) {
                strip(s, from.clone().addScaledVector(along, at), from.clone().addScaledVector(along, Math.min(end, at + step * (dashed ? 0.6 : 1))), width, c)
            }
            if (last) {
                const across = vec(along.z, 0, -along.x)
                triangle(s, to, from.clone().addScaledVector(along, end).addScaledVector(across, width * 1.6), from.clone().addScaledVector(along, end).addScaledVector(across, -width * 1.6), c)
            }
        })
    },
    circle(s, { radius = 0.5, width = 0.05 }, c) {
        const at = (r: number, i: number) => vec(Math.cos((i / 48) * Math.PI * 2) * r, 0, Math.sin((i / 48) * Math.PI * 2) * r)
        for (let i = 0; i < 48; i++) {
            triangle(s, at(radius, i), at(radius - width, i), at(radius, i + 1), c)
            triangle(s, at(radius - width, i), at(radius - width, i + 1), at(radius, i + 1), c)
        }
    },
}
function triangle(s: Solid, a: Vector3, b: Vector3, c: Vector3, paintIt: Coat) {
    const g = new BufferGeometry()
    g.setAttribute("position", new Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...c.toArray()], 3))
    g.setAttribute("normal", new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    s.add(g, paintIt)
    g.dispose()
}
function strip(s: Solid, from: Vector3, to: Vector3, width: number, c: Coat) {
    const along = to.clone().sub(from).normalize()
    const across = vec(along.z, 0, -along.x).multiplyScalar(width / 2)
    const corners = [from.clone().add(across), from.clone().sub(across), to.clone().add(across), to.clone().sub(across)]
    triangle(s, corners[0], corners[1], corners[2], c)
    triangle(s, corners[1], corners[3], corners[2], c)
}

/* ---------- see-through things ---------- */

/** The net of a goal: down the back and over the two sides. Its texture repeats every 12 cm. */
function netGeometry({ width = 3, height = 2, depth = height * 0.5 }: DrillProp) {
    const x = width / 2
    const points: number[] = []
    const uv: number[] = []
    const face = (corners: [number, number, number][], flat: (p: [number, number, number]) => [number, number]) => {
        for (const p of corners) {
            points.push(...p)
            const [u, v] = flat(p)
            uv.push(u / 0.12, v / 0.12)
        }
    }
    const top = height
    const slope = Math.hypot(top, depth)
    const down = ([px, py]: [number, number, number]): [number, number] => [px, (1 - py / top) * slope]
    face([[-x, top, 0], [-x, 0, depth], [x, top, 0]], down)
    face([[x, top, 0], [-x, 0, depth], [x, 0, depth]], down)
    for (const side of [-x, x]) face([[side, top, 0], [side, 0, 0], [side, 0, depth]], ([, py, pz]) => [pz, py])
    const g = new BufferGeometry()
    g.setAttribute("position", new Float32BufferAttribute(points, 3))
    g.setAttribute("uv", new Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    return g
}
const netMaterial = () =>
    new MeshBasicMaterial({
        map: paint(64, 64, (g) => {
            g.clearRect(0, 0, 64, 64)
            g.strokeStyle = "rgba(235,240,236,.75)"
            g.lineWidth = 5
            g.strokeRect(0, 0, 64, 64)
        }, [1, 1]),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
    })

function zoneMesh({ width = 1, depth = 1, radius, colour = "green" }: DrillProp) {
    const solid = new Solid()
    if (radius) {
        for (let i = 0; i < 40; i++) {
            const at = (k: number) => vec(Math.cos((k / 40) * Math.PI * 2) * radius, 0, Math.sin((k / 40) * Math.PI * 2) * radius)
            triangle(solid, vec(), at(i + 1), at(i), coat(colour))
        }
    } else strip(solid, vec(0, 0, -depth / 2), vec(0, 0, depth / 2), width, coat(colour))
    const mesh = solid.mesh(new MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false, side: DoubleSide }))
    mesh.castShadow = false
    mesh.renderOrder = 1
    return mesh
}

/* ---------- the drill's props ---------- */

const GRIPPED: ReadonlySet<PropType> = new Set(["dumbbell", "barbell", "kettlebell", "rod", "pole", "flag", "band", "skipping_rope"])

/** Which of his hands are closed round something. */
export function grips(animation: DrillAnimation) {
    const props = animation.props ?? []
    const holds = (hand: "right_hand" | "left_hand") =>
        props.some(({ type, hold, from, to }) => {
            if (type === "pullup_bar" || type === "skipping_rope" || (type === "barbell" && hold)) return true
            return GRIPPED.has(type) && [hold, from, to].some((where) => where === hand || where === "hands")
        })
    return { right: holds("right_hand"), left: holds("left_hand") }
}

/** Where a prop stands: `[x, z]` on the turf, `[x, y, z]` above it. */
const spot = (at: number[] | undefined) => (!at ? vec() : at.length === 3 ? vec(at[0], at[1], at[2]) : vec(at[0], 0, at[1]))
const one = vec(1, 1, 1)

export function createProps(animation: DrillAnimation, scene: Object3D, ground: Object3D, makeBall: () => Mesh) {
    const props = animation.props ?? []
    const still = new Solid()
    const flat = new Solid()
    const material = solidMaterial()
    const nets: Matrix4[] = []
    const netShapes: BufferGeometry[] = []
    const movers: ((skeleton: Skeleton, t: number) => void)[] = []
    const walls: Object3D[] = []

    /** One prop on its own, in its own space. */
    const alone = (prop: DrillProp, held: boolean): Object3D => {
        if (prop.type === "ball") {
            const group = new Group()
            const mesh = makeBall()
            if (!held) mesh.position.y = BALL_RADIUS
            group.add(mesh)
            return group
        }
        if (prop.type === "zone") return zoneMesh(prop)
        const solid = new Solid()
        DRAW[prop.type]?.(solid, prop, coat(prop.colour ?? DEFAULT_COLOUR[prop.type] ?? "white"), held)
        return solid.mesh(material)
    }

    for (const prop of props) {
        const { type, keys, hold, from, to } = prop
        const own = turned(prop.tilt ?? 0, prop.turn ?? 0, prop.roll ?? 0)

        if (type === "skipping_rope") {
            movers.push(skippingRope(prop, animation.loop, scene))
            continue
        }
        if (type === "band" || (type === "rod" && (typeof from === "string" || typeof to === "string"))) {
            movers.push(stretched(prop, scene, material))
            continue
        }
        if (hold) {
            const object = alone(prop, true)
            const at = spot(prop.at)
            scene.add(object)
            movers.push((skeleton) => {
                const holder = holdPose(skeleton, hold)
                object.quaternion.copy(holder.turn).multiply(own)
                object.position.copy(at).applyQuaternion(holder.turn).add(holder.at)
            })
            continue
        }
        if (keys) {
            const object = alone(prop, false)
            const curve = loopingCurve(keys.map((key) => [...key, 0, 0, 0].slice(0, 7)), animation.loop)
            scene.add(object)
            movers.push((_, t) => {
                const [x, y, z, turn, tilt, roll] = curve(t).values
                object.position.set(x, y, z)
                object.quaternion.copy(turned(tilt, turn, roll)).multiply(own)
            })
            continue
        }

        const { count = 1, step = [0, 1] } = prop.repeat ?? {}
        for (let i = 0; i < count; i++) {
            const at = spot(prop.at).addScaledVector(spot(step), i)
            const place = new Matrix4().compose(at, own, one)
            if (type === "ball" || type === "zone" || type === "wall") {
                const object = alone(prop, false)
                object.applyMatrix4(place)
                if (type === "zone") object.position.y += 0.012
                if (type === "wall") walls.push(object)
                ground.add(object)
                continue
            }
            if (type === "goal") {
                nets.push(place)
                netShapes.push(netGeometry(prop))
            }
            if (FLAT.has(type)) place.premultiply(new Matrix4().makeTranslation(0, 0.014, 0))
            const solid = FLAT.has(type) ? flat : still
            const start = solid.size
            DRAW[type]?.(solid, prop, coat(prop.colour ?? DEFAULT_COLOUR[type] ?? "white"), false)
            solid.place(place, start)
        }
    }

    if (still.size) ground.add(still.mesh(material))
    if (flat.size) {
        const mesh = flat.mesh(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }))
        mesh.castShadow = false
        ground.add(mesh)
    }
    if (nets.length) {
        const net = netMaterial()
        nets.forEach((place, i) => {
            const mesh = new Mesh(netShapes[i], net)
            mesh.applyMatrix4(place)
            mesh.renderOrder = 1
            ground.add(mesh)
        })
    }

    return {
        pose(skeleton: Skeleton, t: number, camera: Camera) {
            for (const move of movers) move(skeleton, t)
            // A wall between him and the camera would be all there is to see.
            for (const wall of walls) wall.visible = wall.worldToLocal(camera.position.clone()).z < 0.4
        },
    }
}

const anchorAt = (skeleton: Skeleton, anchor: Anchor) =>
    typeof anchor === "string" ? holdPose(skeleton, anchor).at.clone() : vec(anchor[0], anchor[1], anchor[2])

/** A band, a rope or a stick between two points, either of which may be his. */
function stretched(prop: DrillProp, scene: Object3D, material: MeshStandardMaterial) {
    const solid = new Solid()
    const radius = prop.radius ?? 0.009
    const g = new CylinderGeometry(radius, radius, 1, 12)
    solid.add(g, coat(prop.colour ?? DEFAULT_COLOUR[prop.type] ?? "green"))
    g.dispose()
    const mesh = solid.mesh(material)
    scene.add(mesh)
    return (skeleton: Skeleton) => {
        const from = anchorAt(skeleton, prop.from ?? "right_hand")
        const to = anchorAt(skeleton, prop.to ?? "left_hand")
        const along = to.clone().sub(from)
        const length = Math.max(0.001, along.length())
        mesh.position.copy(from).lerp(to, 0.5)
        mesh.quaternion.setFromUnitVectors(UP, along.divideScalar(length))
        mesh.scale.set(1, length, 1)
    }
}

/** Turns round him from hand to hand; at the start of the loop it is under his feet. */
function skippingRope(prop: DrillProp, loop: number, scene: Object3D) {
    const PIECES = 34
    const turns = Math.max(1, Math.round(prop.turns ?? 1))
    const rope = new InstancedMesh(
        new CylinderGeometry(0.006, 0.006, 1, 8),
        new MeshStandardMaterial({ color: PROP_PAINT[prop.colour ?? "white"], roughness: 0.6 }),
        PIECES
    )
    rope.castShadow = true
    rope.frustumCulled = false
    scene.add(rope)
    const place = new Matrix4()
    return (skeleton: Skeleton, t: number) => {
        const from = holdPose(skeleton, "right_hand").at
        const to = holdPose(skeleton, "left_hand").at
        const angle = (t / loop) * turns * Math.PI * 2
        const ahead = vec(0, 0, 1).applyQuaternion(skeleton.hips.turn).setY(0).normalize()
        const out = ahead.multiplyScalar(-Math.sin(angle)).add(vec(0, -Math.cos(angle)))
        const deep = (from.y + to.y) / 2 - 0.012
        const at = (u: number) => from.clone().lerp(to, u).addScaledVector(out, Math.sin(Math.PI * u) ** 0.62 * deep)
        for (let i = 0; i < PIECES; i++) {
            const a = at(i / PIECES)
            const b = at((i + 1) / PIECES)
            const along = b.clone().sub(a)
            const length = along.length()
            place.compose(a.lerp(b, 0.5), new Quaternion().setFromUnitVectors(UP, along.normalize()), vec(1, length * 1.04, 1))
            rope.setMatrixAt(i, place)
        }
        rope.instanceMatrix.needsUpdate = true
    }
}
