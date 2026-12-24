/**
 * The ball's path (a ribbon on the turf, a thin tube in the air) and the mark
 * where a foot meets the ball. Done is green, still to come is dashed white.
 */

import {
    BufferGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshBasicMaterial,
    RingGeometry,
    ShaderMaterial,
    SphereGeometry,
    Vector3,
    type Camera,
    type Object3D,
} from "three"

import type { DrillAnimation } from "../../../drillAnimation"
import { touchPoint, type Skeleton } from "./figure"
import { BALL_RADIUS, clamp, lerp, smooth, wrap, type Motion } from "./motion"

const UP = new Vector3(0, 1, 0)

const vertexShader = /* glsl */ `
attribute float at;
varying float vAt;
void main() { vAt = at; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`

const fragmentShader = /* glsl */ `
varying float vAt;
uniform float now, shown, reach;
void main() {
  float dash = step(.45, fract(vAt * 26.));
  gl_FragColor = mix(vec4(1., 1., 1., .75 * dash), vec4(.12, 1., .55, 1.), step(vAt, now));
  gl_FragColor.a *= shown * (1. - smoothstep(reach * .6, reach, abs(vAt - now)));
}`

function pathMesh(motion: Motion, ball: NonNullable<Motion["ball"]>, from: number, to: number, steps: number, reach: number) {
    const sides = motion.flies ? 6 : 2
    const points: number[] = []
    const times: number[] = []
    const index: number[] = []
    const at = (t: number) => {
        const [x, y, z] = ball(t)
        // On the turf the path lies on the turf; it rises to the middle of a ball in the air.
        const height = !motion.flies ? 0.022 : motion.free ? y - 0.08 * (1 - smooth((y - BALL_RADIUS) / 0.3)) : y
        return new Vector3(x + motion.velocity[0] * t, height, z + motion.velocity[1] * t)
    }
    for (let i = 0; i <= steps; i++) {
        const t = lerp(from, to, i / steps)
        const centre = at(t)
        const along = at(t + 0.004).sub(at(t - 0.004))
        if (along.lengthSq() < 1e-9) along.set(1, 0, 0)
        along.normalize()
        const across = new Vector3().crossVectors(UP, along)
        if (across.lengthSq() < 1e-6) across.set(1, 0, 0)
        across.normalize()
        const over = new Vector3().crossVectors(along, across)
        for (let j = 0; j < sides; j++) {
            const p = centre.clone()
            if (motion.flies) {
                const a = (j / sides) * Math.PI * 2
                p.addScaledVector(across, Math.cos(a) * 0.008).addScaledVector(over, Math.sin(a) * 0.008)
            } else p.addScaledVector(across, j ? 0.018 : -0.018)
            points.push(p.x, p.y, p.z)
            times.push(t)
        }
        // Nothing is drawn while it is held or out of the picture, or to where a new one appears.
        const loose = (when: number) => motion.ballShown(when) && !motion.ballHeld(when)
        if (i === steps || !loose(t) || !loose(t + (to - from) / steps)) continue
        for (let j = 0; j < (motion.flies ? sides : 1); j++) {
            const a = i * sides + j
            const b = i * sides + ((j + 1) % sides)
            index.push(a, b, a + sides, b, b + sides, a + sides)
        }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3))
    geometry.setAttribute("at", new Float32BufferAttribute(times, 1))
    geometry.setIndex(index)
    const material = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { now: { value: 0 }, shown: { value: 1 }, reach: { value: reach } },
        vertexShader,
        fragmentShader,
    })
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    return { mesh, uniforms: material.uniforms, from, to }
}

export function createPath(motion: Motion, animation: DrillAnimation, scene: Object3D, ground: Object3D) {
    const { loop } = motion
    const start = animation.path_from
    const travelling = motion.velocity.some((v) => v !== 0)
    // One long ribbon that shows only what is near in time: nothing to stitch where the loop closes.
    const long = travelling || motion.free
    const reach = travelling ? 1 : Math.min(1.1, loop * 0.45)
    const half = loop / 2
    const ball = motion.ball
    const pieces =
        ball === null || start == null
            ? []
            : long
              ? [pathMesh(motion, ball, -loop, 2 * loop, 360, reach)]
              : [pathMesh(motion, ball, start, start + half, 150, 99), pathMesh(motion, ball, start + half, start + loop, 150, 99)]
    for (const piece of pieces) (travelling ? ground : scene).add(piece.mesh)

    const mark = new Group()
    const spot = (geometry: BufferGeometry, color: number) => {
        const mesh = new Mesh(geometry, new MeshBasicMaterial({ color, depthTest: false, transparent: true, side: DoubleSide, toneMapped: false }))
        mesh.renderOrder = 5
        mark.add(mesh)
        return mesh
    }
    const dot = spot(new SphereGeometry(0.019, 16, 12), 0x19ff8f)
    const halo = spot(new RingGeometry(0.034, 0.045, 32), 0xffffff)
    scene.add(mark)

    return {
        pose(t: number, camera: Camera, skeleton: Skeleton) {
            const u = wrap(t, loop)
            for (const { mesh, uniforms, from, to } of pieces) {
                if (long) {
                    uniforms.now.value = u
                    continue
                }
                const now = u < from && to > loop ? u + loop : u
                mesh.visible = now >= from && now <= to
                uniforms.now.value = now
                uniforms.shown.value = smooth((now - from) / 0.05)
            }

            let strength = 0
            let touch = motion.touches[0]
            for (const candidate of motion.touches) {
                const away = Math.abs(u - candidate.t)
                const near = clamp(1 - Math.min(away, loop - away) / 0.075)
                if (near > strength) {
                    strength = near
                    touch = candidate
                }
            }
            const part = strength > 0.02 && ball && motion.ballShown(t) ? touchPoint(skeleton, touch.by) : null
            mark.visible = part !== null
            if (!part || !ball) return
            const at = new Vector3(...ball(t))
            const towards = part.clone().sub(at)
            if (!motion.free) {
                const foot = motion.foot(touch.by === "L" ? 1 : -1, t)
                if (motion.flies) towards.set(0, -1, -0.35)
                else if (foot.y > 0.24) towards.set(0, 1, -0.15) // the sole, on top
                else towards.set(foot.x + Math.sin(foot.turn) * 0.08, foot.y - 0.04, foot.z + Math.cos(foot.turn) * 0.08).sub(at)
            }
            mark.position.copy(at).addScaledVector(towards.normalize(), BALL_RADIUS)
            halo.quaternion.copy(camera.quaternion)
            const opacity = smooth(strength * 1.6)
            dot.material.opacity = opacity
            halo.material.opacity = opacity
        },
    }
}
