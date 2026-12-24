/**
 * The ball: twelve black pentagons, twenty white hexagons, a small G on a few
 * of them. It rolls exactly as far as it travels.
 */

import { Euler, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from "three"

import { drawMark } from "./brand"
import { BALL_RADIUS, lerp, smooth, type Motion } from "./motion"
import { paint } from "./paint"

type Panel = { normal: Vector3; distance: number; black: boolean; logo: boolean; across: Vector3; up: Vector3 }

/** The faces of a truncated icosahedron, by direction and distance from the middle. */
function panels(): Panel[] {
    const phi = (1 + Math.sqrt(5)) / 2
    const all: Panel[] = []
    const add = (x: number, y: number, z: number, black: boolean) => {
        const normal = new Vector3(x, y, z).normalize()
        const pole = Math.abs(normal.y) > 0.95 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0)
        const across = new Vector3().crossVectors(pole, normal).normalize()
        all.push({ normal, distance: black ? 2.32744 : 2.26728, black, logo: false, across, up: new Vector3().crossVectors(normal, across) })
    }
    const signs = [1, -1]
    for (const a of signs) for (const b of signs) {
        add(0, a, b * phi, true)
        add(a, b * phi, 0, true)
        add(b * phi, 0, a, true)
        add(0, a * phi, b / phi, false)
        add(a * phi, b / phi, 0, false)
        add(b / phi, 0, a * phi, false)
        for (const c of signs) add(a, b, c, false)
    }
    const marked: Panel[] = []
    for (const panel of all) {
        if (!panel.black && marked.every((other) => other.normal.dot(panel.normal) < 0.35)) {
            panel.logo = true
            marked.push(panel)
        }
    }
    return all
}

function ballTexture() {
    const W = 512
    const H = 256
    const M = 128
    const LOGO = 0.2
    const white = [250, 249, 243]
    const black = [22, 33, 29]
    const seam = [154, 162, 159]
    const all = panels()

    const stencil = document.createElement("canvas")
    stencil.width = stencil.height = M
    const s = stencil.getContext("2d")
    if (s) drawMark(s, M / 2, M / 2, M * 0.92, "#000")
    const mark = s?.getImageData(0, 0, M, M).data

    return paint(W, H, (g) => {
        const image = g.createImageData(W, H)
        const p = new Vector3()
        for (let y = 0, k = 0; y < H; y++) {
            const polar = ((y + 0.5) / H) * Math.PI
            for (let x = 0; x < W; x++, k += 4) {
                const round = ((x + 0.5) / W) * Math.PI * 2
                p.set(-Math.cos(round) * Math.sin(polar), Math.cos(polar), Math.sin(round) * Math.sin(polar))
                let best = -9
                let second = -9
                let panel = all[0]
                for (const candidate of all) {
                    const v = candidate.normal.dot(p) / candidate.distance
                    if (v > best) {
                        second = best
                        best = v
                        panel = candidate
                    } else if (v > second) second = v
                }
                let ink = panel.black ? 1 : 0
                if (panel.logo && mark) {
                    const flat = panel.normal.dot(p)
                    const u = panel.across.dot(p) / flat
                    const v = panel.up.dot(p) / flat
                    if (Math.abs(u) < LOGO && Math.abs(v) < LOGO) {
                        const row = Math.floor((0.5 - v / LOGO / 2) * M)
                        ink = mark[(row * M + Math.floor((u / LOGO / 2 + 0.5) * M)) * 4 + 3] / 255
                    }
                }
                const face = smooth((best - second) / 0.011)
                for (let i = 0; i < 3; i++) image.data[k + i] = lerp(seam[i], lerp(white[i], black[i], ink), face)
                image.data[k + 3] = 255
            }
        }
        g.putImageData(image, 0, 0)
    })
}

export function createBall() {
    const mesh = new Mesh(
        new SphereGeometry(BALL_RADIUS, 40, 28),
        new MeshStandardMaterial({ roughness: 0.36, map: ballTexture() })
    )
    mesh.castShadow = mesh.receiveShadow = true

    let last: { at: Vector3; t: number } | null = null
    const axis = new Vector3()

    return {
        mesh,
        /** Another one just like it, to lie around or be held. */
        copy() {
            const other = new Mesh(mesh.geometry, mesh.material)
            other.castShadow = other.receiveShadow = true
            return other
        },
        pose(motion: Motion, t: number) {
            mesh.visible = motion.ballShown(t)
            if (!motion.ball) return
            const at = new Vector3(...motion.ball(t))
            if (last) {
                const dt = t - last.t
                const moved = at.clone().sub(last.at)
                moved.y = 0
                // The ground moves, so the ball covers more of it.
                moved.x += motion.velocity[0] * dt
                moved.z += motion.velocity[1] * dt
                const distance = moved.length()
                // More than a stride in one frame is a jump in time, not a roll.
                if (distance > 1e-6 && distance < 0.6) {
                    axis.set(moved.z, 0, -moved.x).normalize()
                    mesh.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, distance / BALL_RADIUS))
                }
                if (motion.airborne(t)) mesh.quaternion.premultiply(new Quaternion().setFromEuler(new Euler(-2.6 * dt, 0.5 * dt, 0)))
            }
            last = { at, t }
            mesh.position.copy(at)
        },
    }
}
