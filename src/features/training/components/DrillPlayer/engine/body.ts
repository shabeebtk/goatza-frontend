/**
 * The mannequin.
 *
 * His arms, legs, shirt and shorts BEND ON THE GRAPHICS CHIP. Each is a tube of
 * rings, and a ring is stored as a profile (how far along the limb, how wide),
 * never as finished points: the vertex shader places it from five joints per
 * limb. So a frame costs the phone's processor a little arithmetic, where
 * rebuilding the skin in JavaScript cost it most of the frame on a slow phone.
 *
 * Boots, hands and head are rigid. Everything shares two materials.
 */

import {
    BufferGeometry,
    CapsuleGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Euler,
    Float32BufferAttribute,
    Matrix4,
    Mesh,
    MeshDepthMaterial,
    MeshStandardMaterial,
    Quaternion,
    SphereGeometry,
    Vector2,
    Vector3,
    type IUniform,
    type Object3D,
    type Texture,
    type WebGLProgramParametersWithUniforms,
} from "three"

import { drawMark, drawWord, LOOK } from "./brand"
import { clamp, type Motion, type Side } from "./motion"
import { createRandom, paint } from "./paint"

const THIGH = 0.44
const SHIN = 0.44
const UPPER_ARM = 0.285
const FOREARM = 0.255
const HIP_HALF = 0.092
/** Shirt profile heights: 0 = hips, 1 = the base of the neck. */
const HEM = -0.155
const COLLAR = 1.035

const LEFT_LEG = 0
const RIGHT_LEG = 1
const LEFT_ARM = 2
const RIGHT_ARM = 3
const NECK = 4
const LIMBS = 5

type Part = "skin" | "sock" | "hoop" | "black" | "shirt" | "rightBoot" | "leftBoot" | "sole" | "lace"
const PAINT: Record<Part, [colour: string, roughness: number]> = {
    skin: [LOOK.skin, 0.5],
    sock: [LOOK.sock, 0.85],
    hoop: [LOOK.brand, 0.8],
    black: [LOOK.ink, 0.72],
    shirt: ["#ffffff", 0.72], // its colours are in the texture
    rightBoot: [LOOK.rightBoot, 0.34],
    leftBoot: [LOOK.leftBoot, 0.34],
    sole: [LOOK.sole, 0.55],
    lace: [LOOK.lace, 0.5],
}

/** `[along, half width, front, back]` */
type Ring = [number, number, number, number]
type Tube = { limb: number; part: Part; rings: number; keys: Ring[]; texture?: (along: number) => number }

const LEG_TUBES: Omit<Tube, "limb">[] = [
    { part: "skin", rings: 30, keys: [[0.3, 0.078, 0.08, 0.08], [0.6, 0.073, 0.078, 0.075], [0.85, 0.058, 0.06, 0.061], [1, 0.054, 0.055, 0.056], [1.12, 0.05, 0.05, 0.055], [1.3, 0.05, 0.046, 0.062]] },
    { part: "sock", rings: 34, keys: [[1.13, 0.049, 0.049, 0.054], [1.135, 0.057, 0.055, 0.062], [1.15, 0.0595, 0.057, 0.066], [1.2, 0.058, 0.054, 0.069], [1.34, 0.058, 0.049, 0.077], [1.55, 0.05, 0.043, 0.063], [1.8, 0.038, 0.036, 0.042], [2.02, 0.038, 0.039, 0.043]] },
    { part: "hoop", rings: 7, keys: [[1.225, 0.05, 0.045, 0.06], [1.227, 0.0592, 0.0535, 0.0718], [1.262, 0.0598, 0.0522, 0.0745], [1.264, 0.05, 0.045, 0.06]] },
    { part: "hoop", rings: 7, keys: [[1.3, 0.05, 0.045, 0.06], [1.302, 0.0598, 0.0512, 0.0765], [1.337, 0.0597, 0.0508, 0.0785], [1.339, 0.05, 0.045, 0.06]] },
    { part: "black", rings: 34, keys: [[-0.24, 0.004, 0.004, 0.004], [-0.18, 0.066, 0.066, 0.08], [-0.02, 0.09, 0.09, 0.112], [0.2, 0.103, 0.105, 0.112], [0.42, 0.107, 0.11, 0.108], [0.58, 0.112, 0.117, 0.112], [0.6, 0.112, 0.117, 0.112], [0.605, 0.104, 0.108, 0.104], [0.56, 0.08, 0.08, 0.08]] },
]
const ARM_TUBES: Omit<Tube, "limb">[] = [
    { part: "skin", rings: 30, keys: [[0.25, 0.044, 0.044, 0.046], [0.6, 0.041, 0.039, 0.044], [0.9, 0.034, 0.034, 0.035], [1.08, 0.034, 0.034, 0.034], [1.3, 0.038, 0.037, 0.037], [1.7, 0.028, 0.027, 0.027], [2.03, 0.022, 0.019, 0.019]] },
    { part: "black", rings: 32, keys: [[-0.3, 0.004, 0.004, 0.004], [-0.25, 0.034, 0.034, 0.04], [-0.12, 0.052, 0.05, 0.056], [0.03, 0.0605, 0.058, 0.062], [0.2, 0.062, 0.06, 0.063], [0.42, 0.0625, 0.062, 0.063], [0.64, 0.0665, 0.0665, 0.0665], [0.655, 0.066, 0.066, 0.066], [0.657, 0.058, 0.058, 0.058], [0.58, 0.043, 0.043, 0.043]] },
    { part: "black", rings: 8, keys: [[0.585, 0.05, 0.05, 0.05], [0.587, 0.0668, 0.0668, 0.0668], [0.655, 0.0685, 0.0685, 0.0685], [0.661, 0.055, 0.055, 0.055]] },
]
const NECK_TUBE: Omit<Tube, "limb"> = { part: "skin", rings: 10, keys: [[0, 0.062, 0.062, 0.066], [0.5, 0.056, 0.056, 0.06], [1, 0.053, 0.053, 0.057], [2, 0.05, 0.05, 0.053]] }

/** How high on the shirt texture a point is (0.1 to 1). Below 0.1 is plain white, for the shorts. */
const onShirt = (along: number) => 0.1 + 0.9 * clamp((along - HEM) / (COLLAR + 0.05 - HEM))
const SHIRT_TUBE: Tube = { limb: 0, part: "shirt", rings: 48, texture: onShirt, keys: [[-0.15, 0.165, 0.1, 0.115], [-0.155, 0.1965, 0.13, 0.146], [-0.08, 0.192, 0.129, 0.146], [0.05, 0.177, 0.121, 0.133], [0.2, 0.16, 0.112, 0.113], [0.42, 0.162, 0.116, 0.11], [0.62, 0.178, 0.124, 0.118], [0.76, 0.19, 0.116, 0.118], [0.87, 0.18, 0.097, 0.106], [0.945, 0.13, 0.076, 0.086], [0.99, 0.08, 0.064, 0.069], [1.035, 0.062, 0.058, 0.062]] }
const SHORTS_TUBE: Tube = { limb: 1, part: "black", rings: 18, keys: [[-0.275, 0.004, 0.004, 0.004], [-0.26, 0.07, 0.06, 0.07], [-0.2, 0.137, 0.096, 0.117], [-0.12, 0.162, 0.107, 0.127], [-0.02, 0.157, 0.102, 0.114], [0.06, 0.13, 0.09, 0.1]] }

/* ---------- the shaders ---------- */

const ATTRIBUTES = /* glsl */ `
attribute vec4 profile, profileStep;
attribute float angle, limb, rough;
varying float vRough;`

/** A ring on a limb: hip to knee to ankle, rounded at the joint. */
const PLACE_LIMB = /* glsl */ `${ATTRIBUTES}
uniform vec3 jointA[${LIMBS}], jointB[${LIMBS}], jointC[${LIMBS}], hinge[${LIMBS}];
uniform float bent[${LIMBS}];
vec3 place(vec4 p, float a) {
  int i = int(limb + .5);
  vec3 A = jointA[i], B = jointB[i], C = jointC[i], side = hinge[i];
  vec3 upper = B - A, lower = C - B, centre, along;
  float s = p.x, front = p.z, e = .22;
  if (s <= 1. - e) { centre = A + upper * s; along = upper; }
  else if (s >= 1. + e) { centre = B + lower * (s - 1.); along = lower; }
  else {
    float t = (s - 1. + e) / (2. * e);
    vec3 m = mix(B - upper * e, B, t), n = mix(B, B + lower * e, t);
    centre = mix(m, n, t); along = n - m;
    front += (1. - abs(2. * t - 1.)) * bent[i] * .03;
  }
  along = normalize(along);
  vec3 forward = cross(side, along);
  float c = cos(a), s1 = sin(a);
  return centre + side * c * p.y + forward * s1 * (s1 > 0. ? front : p.w);
}`

/** A ring on the trunk: a curve from the hips to the neck. The hem swings out over a lifted thigh. */
const PLACE_TRUNK = /* glsl */ `${ATTRIBUTES}
uniform vec3 spineA, spineB, spineC, spineD, hipSide, chestSide, hipUp, chestUp;
uniform vec2 hemLift;
vec3 place(vec4 p, float a) {
  float u = p.x, v = 1. - u;
  vec3 centre, along;
  if (u < 0.) { centre = spineA + hipUp * u * .5; along = hipUp; }
  else if (u > 1.) { centre = spineD + chestUp * (u - 1.) * .5; along = chestUp; }
  else {
    centre = spineA * v * v * v + spineB * 3. * v * v * u + spineC * 3. * v * u * u + spineD * u * u * u;
    along = normalize((spineB - spineA) * v * v + (spineC - spineB) * 2. * v * u + (spineD - spineC) * u * u);
  }
  vec3 side = mix(hipSide, chestSide, clamp(u, 0., 1.));
  side = normalize(side - along * dot(side, along));
  vec3 forward = cross(side, along);
  float c = cos(a), s = sin(a);
  float front = p.z + (1. - limb) * smoothstep(.24, -.14, u) * max(s, 0.) * mix(hemLift.y, hemLift.x, smoothstep(-.55, .55, c));
  c = sign(c) * pow(abs(c) + 1e-5, .9);
  s = sign(s) * pow(abs(s) + 1e-5, .9);
  return centre + side * c * p.y + forward * s * (s > 0. ? front : p.w);
}`

const NORMAL = /* glsl */ `
vec3 placed = place(profile, angle);
vec3 up1 = place(profile + profileStep * .3, angle) - place(profile - profileStep * .3, angle);
vec3 round1 = place(profile, angle + .04) - place(profile, angle - .04);
vec3 objectNormal = normalize(cross(up1, round1) + vec3(1e-9));`

function readRoughness(shader: WebGLProgramParametersWithUniforms) {
    shader.fragmentShader =
        "varying float vRough;\n" +
        shader.fragmentShader.replace("#include <roughnessmap_fragment>", "float roughnessFactor = vRough;")
}

/* ---------- building ---------- */

/** Catmull-Rom through the profile keys. */
function resample(keys: Ring[], count: number): Ring[] {
    const last = keys.length - 1
    return Array.from({ length: count }, (_, i) => {
        const u = (i / (count - 1)) * last
        const k = Math.min(last - 1, Math.floor(u))
        const f = u - k
        const a = keys[Math.max(0, k - 1)]
        const b = keys[k]
        const c = keys[k + 1]
        const d = keys[Math.min(last, k + 2)]
        return b.map((_, j) => {
            const v = 0.5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f)
            return j ? Math.max(0.0006, v) : v
        }) as Ring
    })
}

type Painted = { colours: number[]; rough: number[] }
function paintPart(out: Painted, part: Part, count: number) {
    const [hex, roughness] = PAINT[part]
    const c = new Color(hex)
    for (let i = 0; i < count; i++) {
        out.colours.push(c.r, c.g, c.b)
        out.rough.push(roughness)
    }
}

/** Tubes → one mesh whose points the shader places. */
function bendingMesh(tubes: Tube[], place: string, uniforms: Record<string, IUniform>, segments: number, map: Texture | null) {
    const painted: Painted = { colours: [], rough: [] }
    const profile: number[] = []
    const profileStep: number[] = []
    const angle: number[] = []
    const limb: number[] = []
    const uv: number[] = []
    const index: number[] = []

    for (const tube of tubes) {
        const rings = resample(tube.keys, tube.rings)
        const first = angle.length
        rings.forEach((ring, i) => {
            const before = rings[Math.max(0, i - 1)]
            const after = rings[Math.min(rings.length - 1, i + 1)]
            const half = i === 0 || i === rings.length - 1 ? 1 : 0.5
            for (let j = 0; j <= segments; j++) {
                profile.push(...ring)
                profileStep.push(...ring.map((_, k) => (after[k] - before[k]) * half))
                angle.push((j / segments) * Math.PI * 2)
                limb.push(tube.limb)
                if (tube.texture) uv.push(1 - j / segments, tube.texture(ring[0]))
                else uv.push(0.5, 0.03)
            }
        })
        for (let i = 0; i < rings.length - 1; i++) {
            for (let j = 0; j < segments; j++) {
                const a = first + i * (segments + 1) + j
                const b = a + segments + 1
                index.push(a, b, a + 1, a + 1, b, b + 1)
            }
        }
        paintPart(painted, tube.part, rings.length * (segments + 1))
    }

    const geometry = new BufferGeometry()
    const set = (name: string, values: number[], size: number) => geometry.setAttribute(name, new Float32BufferAttribute(values, size))
    const empty = new Array<number>(angle.length * 3).fill(0)
    set("position", empty, 3) // unused: the shader places every point
    set("normal", empty, 3)
    set("color", painted.colours, 3)
    set("rough", painted.rough, 1)
    set("profile", profile, 4)
    set("profileStep", profileStep, 4)
    set("angle", angle, 1)
    set("limb", limb, 1)
    set("uv", uv, 2)
    geometry.setIndex(index)

    const material = new MeshStandardMaterial({ vertexColors: true, map })
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader =
            place +
            "\n" +
            shader.vertexShader
                .replace("#include <beginnormal_vertex>", NORMAL)
                .replace("#include <begin_vertex>", "vec3 transformed = placed;\nvRough = rough;")
        readRoughness(shader)
    }
    material.customProgramCacheKey = () => `drill-${place.length}`

    // The shadow needs the same points as the picture.
    const shadow = new MeshDepthMaterial()
    shadow.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader =
            place + "\n" + shader.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = place(profile, angle);")
    }
    shadow.customProgramCacheKey = () => `drill-shadow-${place.length}`

    const mesh = new Mesh(geometry, material)
    mesh.customDepthMaterial = shadow
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    return mesh
}

type SolidRing = [centre: Vector3, width: number, height: number]
const RIGHT = new Vector3(-1, 0, 0)

/** Several shapes baked into one mesh. */
class Solid {
    private positions: number[] = []
    private normals: number[] = []
    private index: number[] = []
    private painted: Painted = { colours: [], rough: [] }

    add(geometry: BufferGeometry, part: Part, at: [number, number, number] = [0, 0, 0], turn?: [number, number, number]) {
        const g = geometry.clone()
        if (turn) g.applyQuaternion(new Quaternion().setFromEuler(new Euler(...turn)))
        g.translate(...at)
        const offset = this.positions.length / 3
        const p = g.getAttribute("position")
        const n = g.getAttribute("normal")
        for (let i = 0; i < p.count; i++) {
            this.positions.push(p.getX(i), p.getY(i), p.getZ(i))
            this.normals.push(n.getX(i), n.getY(i), n.getZ(i))
        }
        const order = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i)
        for (const i of order) this.index.push(i + offset)
        paintPart(this.painted, part, p.count)
        g.dispose()
        return this
    }

    /** A skin over oval rings. `square` below 1 squares the ovals off. `axes` gives each ring its own two directions. */
    loft(rings: SolidRing[], part: Part, segments = 24, square = 1, axes?: (i: number) => [Vector3, Vector3]) {
        const points: number[] = []
        const order: number[] = []
        rings.forEach(([c, width, height], i) => {
            const [x, y] = axes ? axes(i) : [RIGHT, new Vector3(0, 1, 0)]
            for (let j = 0; j <= segments; j++) {
                const a = (j / segments) * Math.PI * 2
                const u = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** square * width
                const v = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** square * height
                points.push(c.x + x.x * u + y.x * v, c.y + x.y * u + y.y * v, c.z + x.z * u + y.z * v)
            }
        })
        for (let i = 0; i < rings.length - 1; i++) {
            for (let j = 0; j < segments; j++) {
                const a = i * (segments + 1) + j
                const b = a + segments + 1
                order.push(a, b, a + 1, a + 1, b, b + 1)
            }
        }
        const g = new BufferGeometry()
        g.setAttribute("position", new Float32BufferAttribute(points, 3))
        g.setIndex(order)
        g.computeVertexNormals()
        // The first and last point of a ring are the same place: give them one normal, so no seam shows.
        const n = g.getAttribute("normal")
        for (let i = 0; i < rings.length; i++) {
            const a = i * (segments + 1)
            const b = a + segments
            const v = new Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
            n.setXYZ(a, v.x, v.y, v.z)
            n.setXYZ(b, v.x, v.y, v.z)
        }
        this.add(g, part)
        g.dispose()
        return this
    }

    /** A round tube along a path. */
    tube(path: Vector3[], radii: number[], part: Part, segments = 12) {
        const axes = (i: number): [Vector3, Vector3] => {
            const along = (path[i + 1] ?? path[i]).clone().sub(path[i - 1] ?? path[i]).normalize()
            const x = RIGHT.clone().addScaledVector(along, -RIGHT.dot(along)).normalize()
            return [x, x.clone().cross(along)]
        }
        return this.loft(path.map((p, i) => [p, radii[i], radii[i]]), part, segments, 1, axes)
    }

    mesh(material: MeshStandardMaterial) {
        const g = new BufferGeometry()
        g.setAttribute("position", new Float32BufferAttribute(this.positions, 3))
        g.setAttribute("normal", new Float32BufferAttribute(this.normals, 3))
        g.setAttribute("color", new Float32BufferAttribute(this.painted.colours, 3))
        g.setAttribute("rough", new Float32BufferAttribute(this.painted.rough, 1))
        g.setIndex(this.index)
        const mesh = new Mesh(g, material)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.frustumCulled = false
        return mesh
    }
}

/** The origin is the ankle, the toe points to +z. */
function buildBoot(side: Side, material: MeshStandardMaterial) {
    const boot = new Solid()
    const upper: Part = side > 0 ? "leftBoot" : "rightBoot"
    /** `[along, half width, bottom, top]`, lifted by 1 so the resampler's floor never touches a height. */
    const shoe = (keys: Ring[], rings: number, part: Part, square: number) =>
        boot.loft(
            resample(keys.map(([z, w, low, high]) => [z, w, low + 1, high + 1]), rings).map(([z, w, low, high]) => [
                new Vector3(0, (low + high) / 2 - 1, z),
                w,
                (high - low) / 2,
            ]),
            part,
            28,
            square
        )
    shoe([[-0.08, 0.004, -0.05, -0.04], [-0.076, 0.022, -0.075, -0.005], [-0.05, 0.036, -0.088, 0.03], [-0.005, 0.0405, -0.088, 0.04], [0.045, 0.043, -0.088, 0.006], [0.095, 0.048, -0.088, -0.024], [0.145, 0.046, -0.087, -0.042], [0.18, 0.034, -0.084, -0.054], [0.198, 0.014, -0.078, -0.064], [0.202, 0.002, -0.072, -0.07]], 34, upper, 0.82)
    shoe([[-0.084, 0.004, -0.092, -0.086], [-0.078, 0.028, -0.098, -0.08], [-0.03, 0.038, -0.098, -0.08], [0.03, 0.037, -0.098, -0.08], [0.1, 0.051, -0.098, -0.08], [0.155, 0.046, -0.096, -0.079], [0.192, 0.026, -0.092, -0.075], [0.206, 0.004, -0.086, -0.079]], 26, "sole", 0.6)
    const stud = new CylinderGeometry(0.007, 0.005, 0.012, 8)
    for (const [x, z] of [[0.024, -0.05], [-0.024, -0.05], [0.03, 0.07], [-0.03, 0.07], [0.032, 0.115], [-0.032, 0.115], [0, 0.155]]) {
        boot.add(stud, "sole", [x, -0.102, z])
    }
    stud.dispose()
    const lace = new CapsuleGeometry(0.0026, 0.028, 3, 8)
    for (let i = 0; i < 4; i++) boot.add(lace, "lace", [0, 0.012 - i * 0.0115, 0.044 + i * 0.017], [0, 0, Math.PI / 2])
    lace.dispose()
    for (const k of [1, -1]) {
        boot.tube(
            [new Vector3(k * 0.036, -0.074, -0.03), new Vector3(k * 0.0425, -0.055, 0), new Vector3(k * 0.0435, -0.035, 0.035), new Vector3(k * 0.036, -0.022, 0.062)],
            [0.002, 0.0042, 0.0042, 0.002],
            "lace",
            8
        )
    }
    return boot.mesh(material)
}

/** The origin is the wrist, the fingers point to +z. */
function buildHand(side: Side, material: MeshStandardMaterial) {
    const hand = new Solid()
    const palm = [[0, 0.021, 0.0185], [0.02, 0.024, 0.0165], [0.045, 0.035, 0.016], [0.07, 0.0405, 0.015], [0.09, 0.038, 0.0125], [0.1, 0.03, 0.006]]
    hand.loft(palm.map(([z, w, h]) => [new Vector3(0, -z * 0.06, z), w, h]), "skin", 22, 0.9)
    const fingers = [[-0.029, 0.062, 0.0092], [-0.0098, 0.072, 0.0096], [0.0098, 0.068, 0.0094], [0.0285, 0.054, 0.0084]]
    fingers.forEach(([x, length, radius], i) => {
        const path: Vector3[] = []
        const radii: number[] = []
        const p = new Vector3(x, -0.005, 0.076)
        const step = length / 8
        let curl = 0.12
        for (let k = 0; k <= 8; k++) {
            path.push(p.clone())
            radii.push(k === 8 ? radius * 0.25 : k === 7 ? radius * 0.68 : radius * (1 - k * 0.035))
            p.add(new Vector3((x * 0.06 * step) / 0.009, -Math.sin(curl) * step, Math.cos(curl) * step))
            curl += 0.11 + i * 0.012
        }
        hand.tube(path, radii, "skin")
    })
    const thumb: Vector3[] = []
    const radii: number[] = []
    const p = new Vector3(-side * 0.026, -0.004, 0.026)
    let out = 0.75
    for (let k = 0; k <= 7; k++) {
        thumb.push(p.clone())
        radii.push(k === 7 ? 0.003 : k === 6 ? 0.0075 : 0.0112 - k * 0.0004)
        p.add(new Vector3(-side * Math.sin(out) * 0.0095, -0.0022, Math.cos(out) * 0.0095))
        out -= 0.13
    }
    hand.tube(thumb, radii, "skin")
    return hand.mesh(material)
}

/** A shop-window head: a brow, a nose and eye hollows, no face. */
function buildHead(material: MeshStandardMaterial) {
    const g = new SphereGeometry(1, 56, 42)
    const p = g.getAttribute("position")
    const d = new Vector3()
    for (let i = 0; i < p.count; i++) {
        d.fromBufferAttribute(p, i).normalize()
        const low = Math.max(0, -d.y)
        const face = Math.max(0, d.z)
        const nose = 0.011 * Math.exp(-(d.x * d.x) / 0.012 - (d.y + 0.16) ** 2 / 0.035) * face
        const brow = 0.004 * Math.exp(-((d.y - 0.14) ** 2) / 0.012) * face
        const eyes = -0.0055 * Math.exp(-((Math.abs(d.x) - 0.33) ** 2) / 0.03 - (d.y + 0.02) ** 2 / 0.014) * face
        p.setXYZ(i, d.x * 0.0885 * (1 - 0.27 * low ** 1.5), d.y * 0.1285, d.z * 0.106 * (1 - 0.12 * low) + nose + brow + eyes + 0.011 * low)
    }
    g.computeVertexNormals()
    const head = new Solid().add(g, "skin").mesh(material)
    g.dispose()
    return head
}

/** Black with the green sash, the mark on the chest and GOATZA on the back. */
function shirtTexture() {
    const W = 1024
    const H = 560
    const random = createRandom()
    const y = (along: number) => H * (1 - onShirt(along))
    const front = W * 0.75
    const back = W * 0.25
    return paint(W, H, (g) => {
        const top = y(1.06)
        const hem = y(HEM)
        g.fillStyle = "#ffffff"
        g.fillRect(0, 0, W, H)
        g.fillStyle = LOOK.ink
        g.fillRect(0, 0, W, hem)
        g.fillStyle = LOOK.brand
        for (const [middle, d] of [[front, 1], [back, -1]]) {
            g.beginPath()
            g.moveTo(middle + d * 207, top)
            g.lineTo(middle + d * 82, top)
            g.lineTo(middle - d * 215, hem)
            g.lineTo(middle - d * 90, hem)
            g.fill()
        }
        drawMark(g, front + 68, y(0.75), 60, "#ffffff", 0.85)
        drawWord(g, back, y(0.74), 55, "#ffffff", 0.85)
        // Soft cloth folds.
        g.lineCap = "round"
        for (let i = 0; i < 26; i++) {
            const x = random() * W
            const at = y(HEM + random() * 0.55)
            const length = 50 + random() * 90
            const sag = (random() - 0.5) * 50
            g.strokeStyle = i % 2 ? "rgba(0,0,0,.016)" : "rgba(255,255,255,.012)"
            for (let width = 5; width > 0; width--) {
                g.lineWidth = width * 5
                g.beginPath()
                g.moveTo(x, at)
                g.quadraticCurveTo(x + length / 2, at + sag, x + length, at + sag * 0.4)
                g.stroke()
            }
        }
    })
}

/* ---------- posing ---------- */

const turned = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, "YXZ"))
const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)

export type Mannequin = {
    /** Everything to put in the scene. */
    objects: Object3D[]
    pose: (motion: Motion, t: number) => void
}

export function createMannequin(): Mannequin {
    const vectors = () => ({ value: Array.from({ length: LIMBS }, () => vec()) })
    const limbs = { jointA: vectors(), jointB: vectors(), jointC: vectors(), hinge: vectors(), bent: { value: new Array<number>(LIMBS).fill(0) } }
    const trunk = {
        spineA: { value: vec() },
        spineB: { value: vec() },
        spineC: { value: vec() },
        spineD: { value: vec() },
        hipSide: { value: vec() },
        chestSide: { value: vec() },
        hipUp: { value: vec() },
        chestUp: { value: vec() },
        hemLift: { value: new Vector2() },
    }

    const tubes: Tube[] = [
        ...[LEFT_LEG, RIGHT_LEG].flatMap((limb) => LEG_TUBES.map((tube) => ({ ...tube, limb }))),
        ...[LEFT_ARM, RIGHT_ARM].flatMap((limb) => ARM_TUBES.map((tube) => ({ ...tube, limb }))),
        { ...NECK_TUBE, limb: NECK },
    ]
    const skin = bendingMesh(tubes, PLACE_LIMB, limbs, 24, null)
    const clothes = bendingMesh([SHIRT_TUBE, SHORTS_TUBE], PLACE_TRUNK, trunk, 44, shirtTexture())

    const solid = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide })
    solid.onBeforeCompile = (shader) => {
        shader.vertexShader =
            "attribute float rough;\nvarying float vRough;\n" +
            shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRough = rough;")
        readRoughness(shader)
    }
    const boots: Record<Side, Mesh> = { 1: buildBoot(1, solid), [-1]: buildBoot(-1, solid) } as Record<Side, Mesh>
    const hands: Record<Side, Mesh> = { 1: buildHand(1, solid), [-1]: buildHand(-1, solid) } as Record<Side, Mesh>
    const head = buildHead(solid)

    /** Two bones from `from` towards `target`, bending towards `pole`. */
    function reach(limb: number, from: Vector3, target: Vector3, pole: Vector3, first: number, second: number) {
        const along = target.clone().sub(from)
        const d = clamp(along.length(), 0.12, first + second - 0.004)
        along.normalize()
        const end = from.clone().addScaledVector(along, d)
        const out = pole.addScaledVector(along, -pole.dot(along)).normalize()
        const a = (first * first - second * second + d * d) / (2 * d)
        const h = Math.sqrt(Math.max(0, first * first - a * a))
        const joint = from.clone().addScaledVector(along, a).addScaledVector(out, h)
        limbs.jointA.value[limb].copy(from)
        limbs.jointB.value[limb].copy(joint)
        limbs.jointC.value[limb].copy(end)
        limbs.hinge.value[limb].crossVectors(along, out).normalize()
        limbs.bent.value[limb] = h / first
        return { joint, end }
    }

    const basis = new Matrix4()

    function pose(motion: Motion, t: number) {
        const body = motion.body(t)
        const ball = motion.ball?.(t)
        const hips = vec(body.x, body.y, body.z)
        const hipTurn = turned(body.forwardLean * 0.35, body.turn, body.sideLean * 0.45)
        // Juggling turns the chest against the hips; everything else takes it along.
        const chestTurn = turned(body.forwardLean, body.turn * (motion.inAir ? -0.5 : 0.55), body.sideLean)
        const chest = hips.clone().add(vec(0, 0.3, 0).applyQuaternion(hipTurn.clone().slerp(chestTurn, 0.5)))
        const neck = chest.clone().add(vec(0, 0.205, 0).applyQuaternion(chestTurn))

        // He looks at the ball, or ahead when there is none.
        const look = ball ? vec(...ball).sub(neck) : vec(0, -0.1, 1)
        const down = ball ? clamp(0.42 * Math.atan2(-look.y + 0.12, Math.max(0.3, look.z)), -0.3, 0.56) : 0.05 + body.forwardLean * 0.4
        const aside = clamp(Math.atan2(look.x, Math.max(0.5, look.z + 0.4)), -0.55, 0.55) * 0.8
        const headTurn = turned(down, aside, body.sideLean * 0.3)
        const skull = neck.clone().add(vec(0, 0.06, 0.008).applyQuaternion(chestTurn)).add(vec(0, 0.122, 0.022).applyQuaternion(headTurn))
        head.position.copy(skull)
        head.quaternion.copy(headTurn)

        trunk.spineA.value.copy(hips)
        trunk.spineD.value.copy(neck)
        trunk.hipSide.value.set(1, 0, 0).applyQuaternion(hipTurn)
        trunk.chestSide.value.set(1, 0, 0).applyQuaternion(chestTurn)
        trunk.hipUp.value.set(0, 1, 0).applyQuaternion(hipTurn)
        trunk.chestUp.value.set(0, 1, 0).applyQuaternion(chestTurn)
        trunk.spineB.value.copy(hips).addScaledVector(trunk.hipUp.value, 0.2)
        trunk.spineC.value.copy(neck).addScaledVector(trunk.chestUp.value, -0.2)

        const throat = neck.clone().addScaledVector(trunk.chestUp.value, -0.03)
        const nape = skull.clone().add(vec(0, -0.035, -0.02).applyQuaternion(headTurn))
        const neckAlong = nape.clone().sub(throat).normalize()
        const chestSide = trunk.chestSide.value
        limbs.jointA.value[NECK].copy(throat)
        limbs.jointC.value[NECK].copy(nape)
        limbs.jointB.value[NECK].copy(throat).lerp(nape, 0.5).addScaledVector(vec(0, 0, -1).applyQuaternion(chestTurn), 0.006)
        limbs.hinge.value[NECK].copy(chestSide).addScaledVector(neckAlong, -chestSide.dot(neckAlong)).normalize()

        const ahead = vec(0, 0, 1).applyQuaternion(hipTurn)
        for (const side of [1, -1] as const) {
            const foot = motion.foot(side, t)
            const other = motion.foot(side === 1 ? -1 : 1, t)

            const hip = hips.clone().add(vec(side * HIP_HALF, -0.035, 0).applyQuaternion(hipTurn))
            const kneeOut = vec(Math.sin(body.turn * 0.6 + foot.turn * 0.5) + side * 0.12, 0.1, 1)
            const leg = reach(side > 0 ? LEFT_LEG : RIGHT_LEG, hip, vec(foot.x, foot.y, foot.z), kneeOut, THIGH, SHIN)
            boots[side].position.copy(leg.end)
            boots[side].quaternion.copy(turned(-foot.lift, foot.turn, 0))

            // The hem makes room for the thigh under it.
            const thigh = leg.joint.sub(hip).normalize()
            const straight = Math.max(0.35, -thigh.dot(trunk.hipUp.value))
            const lift = clamp((0.085 * thigh.dot(ahead)) / straight + 0.108 / straight - 0.122, 0, 0.1)
            if (side > 0) trunk.hemLift.value.x = lift
            else trunk.hemLift.value.y = lift

            // The arms balance the legs: each swings with the opposite foot.
            const wide = motion.inAir ? 0.05 : 0
            const swing = clamp((other.z - foot.z) * 0.5 + (other.y - foot.y) * 0.35, -0.2, 0.2)
            const shoulder = chest.clone().add(vec(side * 0.166, 0.112, -0.008).applyQuaternion(chestTurn))
            const wrist = vec(side * (0.37 + wide + 0.15 * Math.abs(body.sideLean)), -0.265 + wide + Math.abs(swing) * 0.25, 0.11 + swing)
                .applyQuaternion(chestTurn)
                .add(chest)
            const elbowOut = vec(side * 0.7, -0.3, -0.8).applyQuaternion(chestTurn)
            const arm = reach(side > 0 ? LEFT_ARM : RIGHT_ARM, shoulder, wrist, elbowOut, UPPER_ARM, FOREARM)
            const z = arm.end.clone().sub(arm.joint).normalize()
            z.z += 0.12
            z.normalize()
            const y = vec(side * 0.85, 0.45, 0)
            y.addScaledVector(z, -y.dot(z)).normalize()
            hands[side].quaternion.setFromRotationMatrix(basis.makeBasis(vec().crossVectors(y, z), y, z))
            hands[side].position.copy(arm.end)
        }
    }

    return { objects: [skin, clothes, boots[1], boots[-1], hands[1], hands[-1], head], pose }
}
