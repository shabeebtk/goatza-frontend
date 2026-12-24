/**
 * The training hall: turf, a plain panelled wall, two chalk lines, the faint G
 * on the ground, the cones, and the light. The same for every drill.
 */

import {
    BackSide,
    BoxGeometry,
    BufferGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    HemisphereLight,
    InstancedMesh,
    LatheGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    PMREMGenerator,
    Scene,
    SphereGeometry,
    Vector2,
    type WebGLRenderer,
} from "three"

import type { DrillAnimation } from "../../../drillAnimation"
import { drawMark, LOOK } from "./brand"
import type { Motion } from "./motion"
import { createRandom, paint } from "./paint"

const HALL_RADIUS = 8.6
const FLOOR_RADIUS = 9
const FLOOR_REPEAT = 5
/** Metres between two marks on the ground when it moves. */
const MARK_GAP = 4

function turfTexture() {
    const random = createRandom(11)
    return paint(
        1024,
        1024,
        (g) => {
            g.fillStyle = LOOK.turf
            g.fillRect(0, 0, 1024, 1024)
            const shades = ["rgba(8,40,10,.2)", "rgba(120,170,80,.10)", "rgba(40,90,25,.2)"]
            for (let i = 0; i < 45000; i++) {
                g.fillStyle = shades[i % 3]
                g.fillRect(random() * 1024, random() * 1024, 1 + random() * 1.5, 1 + random() * 2.6)
            }
        },
        [FLOOR_REPEAT, FLOOR_REPEAT]
    )
}

function wallTexture() {
    const W = 1024
    const H = 512
    return paint(
        W,
        H,
        (g) => {
            const shade = g.createLinearGradient(0, 0, 0, H)
            shade.addColorStop(0, "#262f2b")
            shade.addColorStop(0.45, "#4d5b55")
            shade.addColorStop(1, "#75867d")
            g.fillStyle = shade
            g.fillRect(0, 0, W, H)
            for (let i = 0; i < 8; i++) {
                const x = i * 128
                g.fillStyle = i % 2 ? "rgba(255,255,255,.03)" : "rgba(0,0,0,.045)"
                g.fillRect(x, 250, 128, 262)
                g.fillStyle = "rgba(8,16,12,.4)"
                g.fillRect(x, 250, 3, 262)
                g.fillStyle = "rgba(255,255,255,.09)"
                g.fillRect(x + 4, 250, 2, 262)
            }
            g.fillStyle = "rgba(8,16,12,.45)"
            g.fillRect(0, 246, W, 5)
            g.fillRect(0, H - 9, W, 9)
        },
        [4, 1]
    )
}

/** Short blades around the player. They catch the light, so the turf is not a flat picture. */
function createGrass() {
    const random = createRandom(23)
    const points: number[] = []
    const normals: number[] = []
    const shades: number[] = []
    for (let blade = 0; blade < 5; blade++) {
        const a = blade * 1.26 + random()
        const r = random() * 0.032
        const x = Math.cos(a) * r
        const z = Math.sin(a) * r
        const wx = -Math.sin(a) * 0.004
        const wz = Math.cos(a) * 0.004
        points.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + Math.cos(a) * 0.008, 0.012 + random() * 0.012, z + Math.sin(a) * 0.008)
        for (let i = 0; i < 3; i++) normals.push(0, 1, 0)
        shades.push(0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 1.4, 1.4, 1.2)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3))
    geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3))
    geometry.setAttribute("color", new Float32BufferAttribute(shades, 3))

    const material = new MeshLambertMaterial({ color: LOOK.grass, vertexColors: true, side: DoubleSide })
    // Lit like the ground they stand on, whichever way a blade faces.
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <normal_fragment_begin>",
            "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;"
        )
    }

    const count = 5200
    const grass = new InstancedMesh(geometry, material, count)
    const place = new Object3D()
    const shade = new Color()
    for (let i = 0; i < count; i++) {
        const r = 2.9 * random() ** 0.6
        const a = random() * Math.PI * 2
        place.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
        place.rotation.y = random() * 6
        place.scale.setScalar(0.85 + random() * 0.5)
        place.updateMatrix()
        grass.setMatrixAt(i, place.matrix)
        grass.setColorAt(i, shade.setScalar(0.85 + random() * 0.3))
    }
    grass.receiveShadow = true
    grass.frustumCulled = false
    return grass
}

/** Soft light from everywhere, for the shine on the boots and the ball. */
function lightTheRoom(renderer: WebGLRenderer, scene: Scene) {
    const room = new Scene()
    const bulb = (at: [number, number, number], size: [number, number, number], power: number) => {
        const mesh = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({ color: new Color(power, power, power) }))
        mesh.position.set(...at)
        room.add(mesh)
    }
    room.add(new Mesh(new SphereGeometry(20, 24, 16), new MeshBasicMaterial({ color: 0x9aa59f, side: BackSide })))
    const ground = new Mesh(new CircleGeometry(19, 32), new MeshBasicMaterial({ color: 0x33442f }))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -2
    room.add(ground)
    bulb([6, 9, 5], [7, 0.2, 4], 9)
    bulb([-9, 5, -3], [0.2, 5, 5], 5)
    bulb([9, 4, -5], [0.2, 5, 3], 4)
    const generator = new PMREMGenerator(renderer)
    const target = generator.fromScene(room, 0.03)
    generator.dispose()
    room.traverse((o) => {
        if (o instanceof Mesh) {
            o.geometry.dispose()
            ;(o.material as MeshBasicMaterial).dispose()
        }
    })
    scene.environment = target.texture
    scene.environmentIntensity = 0.5
    return target
}

export function createHall(renderer: WebGLRenderer, scene: Scene, animation: DrillAnimation) {
    scene.background = new Color(0x2c3632)
    renderer.toneMappingExposure = 0.77
    const room = lightTheRoom(renderer, scene)

    scene.add(new HemisphereLight(0xffffff, 0x446644, 0.28 * Math.PI))
    const sun = new DirectionalLight(0xfff8ea, 1.75 * Math.PI)
    sun.position.set(3, 6, 4.2)
    sun.target.position.set(0, 0.7, 0.1)
    sun.castShadow = true
    Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.2, near: 1, far: 16 })
    sun.shadow.normalBias = 0.012
    sun.shadow.bias = -0.0004
    scene.add(sun, sun.target)
    for (const [x, y, z, power] of [[-4, 3.6, -4, 1.3], [4.5, 3.6, -3.5, 0.9]]) {
        const rim = new DirectionalLight(0xe6fff2, power * Math.PI)
        rim.position.set(x, y, z)
        scene.add(rim)
    }

    const turf = turfTexture()
    const floor = new Mesh(new CircleGeometry(FLOOR_RADIUS, 64), new MeshLambertMaterial({ map: turf }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)

    const wall = new Mesh(
        new CylinderGeometry(HALL_RADIUS, HALL_RADIUS, 5.6, 64, 1, true),
        new MeshBasicMaterial({ map: wallTexture(), side: BackSide, toneMapped: false })
    )
    wall.position.y = 2.8
    scene.add(wall)

    const chalk = new MeshLambertMaterial({ color: 0xf2f4ea, polygonOffset: true, polygonOffsetFactor: -2 })
    for (const x of [-2.9, 2.9]) {
        const line = new Mesh(new PlaneGeometry(0.11, 15), chalk)
        line.rotation.x = -Math.PI / 2
        line.position.set(x, 0.004, 0)
        line.receiveShadow = true
        scene.add(line)
    }

    const travelling = animation.travel > 0
    const markGeometry = new PlaneGeometry(2.5, 2.5)
    const markMaterial = new MeshLambertMaterial({
        map: paint(512, 512, (g) => drawMark(g, 256, 256, 480, "rgba(190,240,170,.20)")),
        transparent: true,
        depthWrite: false,
    })
    const marks = (travelling ? [-1, 0, 1] : [0]).map((step) => {
        const mark = new Mesh(markGeometry, markMaterial)
        mark.rotation.x = -Math.PI / 2
        mark.position.set(0, 0.006, 0.1 + step * MARK_GAP)
        mark.receiveShadow = true
        mark.renderOrder = 1
        scene.add(mark)
        return { mark, step }
    })

    /** What stands on the ground, and moves with it. */
    const ground = new Group()
    scene.add(ground)
    const coneShape = new LatheGeometry(
        [[0.03, 0.055], [0.036, 0.056], [0.095, 0.006], [0.1, 0], [0.092, 0], [0.03, 0.05]].map(([x, y]) => new Vector2(x, y)),
        28
    )
    const coneMaterial = new MeshStandardMaterial({ color: LOOK.cone, roughness: 0.75, side: DoubleSide })
    const spots: [number, number][] =
        animation.cones === "square"
            ? [[-1.3, -0.55], [1.3, -0.55], [-1.3, 1.15], [1.3, 1.15]]
            : animation.cones === "line"
              ? Array.from({ length: 17 }, (_, i) => [0, 0.4 + i - 7])
              : []
    for (const [x, z] of spots) {
        const cone = new Mesh(coneShape, coneMaterial)
        cone.position.set(x, 0.003, z)
        cone.castShadow = true
        ground.add(cone)
    }

    // Grass that stood still on a moving ground would look like it slides.
    const grass = travelling ? null : createGrass()
    if (grass) scene.add(grass)

    return {
        ground,
        sun,
        setGrass(on: boolean) {
            if (grass) grass.visible = on
        },
        pose(motion: Motion, t: number) {
            if (!travelling) return
            const gone = motion.speed * t
            ground.position.z = -(gone % animation.travel)
            turf.offset.y = -((gone * FLOOR_REPEAT) / (FLOOR_RADIUS * 2)) % 1
            for (const { mark, step } of marks) mark.position.z = 0.1 + step * MARK_GAP - (gone % MARK_GAP)
        },
        dispose() {
            room.dispose()
        },
    }
}
