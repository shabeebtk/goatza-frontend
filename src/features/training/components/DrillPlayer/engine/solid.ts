/**
 * Rigid things: simple shapes baked into one mesh, each with its own colour and
 * roughness, so a whole goal or a boot is one draw.
 */

import {
    BufferGeometry,
    Color,
    DoubleSide,
    Euler,
    Float32BufferAttribute,
    Matrix3,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    Quaternion,
    Vector3,
    type Material,
    type WebGLProgramParametersWithUniforms,
} from "three"

export type Coat = readonly [colour: string, roughness: number]

export type Painted = { colours: number[]; rough: number[] }
export function paintPart(out: Painted, [hex, roughness]: Coat, count: number) {
    const c = new Color(hex)
    for (let i = 0; i < count; i++) {
        out.colours.push(c.r, c.g, c.b)
        out.rough.push(roughness)
    }
}

/** Roughness comes with the points, so many surfaces share one material. */
export function readRoughness(shader: WebGLProgramParametersWithUniforms) {
    shader.fragmentShader =
        "varying float vRough;\n" +
        shader.fragmentShader.replace("#include <roughnessmap_fragment>", "float roughnessFactor = vRough;")
}

/** The material a `Solid` needs. */
export function solidMaterial() {
    const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide })
    material.onBeforeCompile = (shader) => {
        shader.vertexShader =
            "attribute float rough;\nvarying float vRough;\n" +
            shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRough = rough;")
        readRoughness(shader)
    }
    return material
}

export type SolidRing = [centre: Vector3, width: number, height: number]
const RIGHT = new Vector3(-1, 0, 0)

/** Several shapes baked into one mesh. */
export class Solid {
    private positions: number[] = []
    private normals: number[] = []
    private index: number[] = []
    private painted: Painted = { colours: [], rough: [] }

    add(geometry: BufferGeometry, coat: Coat, at: [number, number, number] = [0, 0, 0], turn?: [number, number, number]) {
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
        paintPart(this.painted, coat, p.count)
        g.dispose()
        return this
    }

    /** A skin over oval rings. `square` below 1 squares the ovals off. `axes` gives each ring its own two directions. */
    loft(rings: SolidRing[], coat: Coat, segments = 24, square = 1, axes?: (i: number) => [Vector3, Vector3]) {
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
        this.add(g, coat)
        g.dispose()
        return this
    }

    /** A round tube along a path. */
    tube(path: Vector3[], radii: number[], coat: Coat, segments = 12) {
        const axes = (i: number): [Vector3, Vector3] => {
            const along = (path[i + 1] ?? path[i]).clone().sub(path[i - 1] ?? path[i]).normalize()
            const x = RIGHT.clone().addScaledVector(along, -RIGHT.dot(along)).normalize()
            return [x, x.clone().cross(along)]
        }
        return this.loft(path.map((p, i) => [p, radii[i], radii[i]]), coat, segments, 1, axes)
    }

    /** Everything added so far, turned and put somewhere else. */
    place(matrix: Matrix4, from = 0) {
        const p = new Vector3()
        const turn = new Matrix3().getNormalMatrix(matrix)
        for (let i = from; i < this.positions.length; i += 3) {
            p.fromArray(this.positions, i).applyMatrix4(matrix).toArray(this.positions, i)
            p.fromArray(this.normals, i).applyMatrix3(turn).normalize().toArray(this.normals, i)
        }
        return this
    }

    get size() {
        return this.positions.length
    }

    mesh(material: Material) {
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
