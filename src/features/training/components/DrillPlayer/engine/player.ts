/**
 * The 3D drill player, without React: one canvas, one drill, a camera.
 *
 * - Nothing is drawn unless something changed: paused, off screen or hidden, it
 *   costs nothing.
 * - ONE at a time. A phone allows only a few 3D canvases and each holds a lot of
 *   memory, so a second player takes over and the first one is told.
 * - When the system takes the graphics away (iOS does, in the background), it
 *   says so and the component builds a new one.
 */

import { Group, InstancedMesh, LinearToneMapping, Mesh, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Material, type Texture } from "three"

import type { DrillAnimation, DrillView } from "../../../drillAnimation"
import { createBall } from "./ball"
import { createMannequin } from "./body"
import { OTHER_KIT, PLAYER_KIT } from "./brand"
import { buildDrill, poseSkeleton } from "./figure"
import { frameOf } from "./frame"
import { createHall } from "./hall"
import { clamp, lerp, smooth } from "./motion"
import { createPath } from "./path"
import { createProps, grips } from "./props"
import { createFrameWatch, QUALITY, startLevel } from "./quality"

/** `[around, above]` in radians: 0 is in front of him, π behind. */
const VIEWS: Record<DrillView, [number, number]> = {
    front: [0.16, 0.13],
    side: [1.28, 0.1],
    back: [Math.PI - 0.12, 0.16],
    top: [0.02, 1.28],
}

const FIELD_OF_VIEW = 30
/** The camera stays this far off the wall. */
const WALL_GAP = 0.6

export type DrillPlayerOptions = {
    host: HTMLElement
    animation: DrillAnimation
    view: DrillView
    /** Pixels at the bottom that the controls cover. */
    covered: number
    /** The viewer turned the picture by hand: no preset is on any more. */
    onTurned: () => void
    /** Another player took over, or the system took the graphics away. This one is already gone. */
    onLost: (why: "replaced" | "context") => void
}

export type DrillPlayer = {
    /** On screen or not. Off screen nothing runs. */
    setVisible: (visible: boolean) => void
    setPlaying: (playing: boolean) => void
    setSpeed: (speed: number) => void
    setView: (view: DrillView) => void
    dispose: () => void
}

let current: { release: () => void } | null = null

/** Throws when the phone can't do 3D. */
export function createDrillPlayer(options: DrillPlayerOptions): DrillPlayer {
    const { host, animation, covered, onTurned, onLost } = options
    const renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" })
    current?.release()

    renderer.toneMapping = LinearToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    const canvas = renderer.domElement
    canvas.setAttribute("aria-hidden", "true")
    host.appendChild(canvas)

    const scene = new Scene()
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 60)
    const { motion, others } = buildDrill(animation)
    const frame3d = frameOf(animation)
    const hall = createHall(renderer, scene, animation, motion, frame3d)
    const mannequin = createMannequin(PLAYER_KIT, grips(animation))
    const ball = createBall()
    scene.add(...mannequin.objects, ball.mesh)
    const props = createProps(animation, scene, hall.ground, ball.copy)
    const company = others.map((other) => {
        const place = new Group()
        place.position.set(other.at[0], 0, other.at[1])
        place.rotation.y = other.turn
        const figure = createMannequin(OTHER_KIT, { right: false, left: false })
        place.add(...figure.objects)
        scene.add(place)
        place.updateMatrixWorld()
        return { ...other, place, figure }
    })
    const path = createPath(motion, animation, scene, hall.ground)

    /* ---------- quality ---------- */

    let level = startLevel(navigator as Navigator & { deviceMemory?: number })
    const watch = createFrameWatch(level)
    const applyQuality = () => {
        const quality = QUALITY[level]
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio))
        hall.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize)
        hall.sun.shadow.map?.dispose()
        hall.sun.shadow.map = null
        hall.setGrass(quality.grass)
    }

    /* ---------- camera ---------- */

    const start = VIEWS[options.view]
    const view = { around: start[0], above: start[1], toAround: start[0], toAbove: start[1], zoom: 1 }

    /** The part of the picture's height the controls leave him. */
    let free = 1
    const tan = Math.tan((FIELD_OF_VIEW * Math.PI) / 360)

    const resize = () => {
        const width = host.clientWidth
        const height = host.clientHeight
        if (!width || !height) return
        renderer.setSize(width, height, false)
        const top = 12
        free = Math.max(0.4, (height - top - covered) / height)
        camera.aspect = width / height
        // He stands in the part the controls leave free.
        camera.setViewOffset(width, height, 0, (covered - top) / 2, width, height)
        camera.updateProjectionMatrix()
        wake()
    }

    /** How far the camera can go this way before it meets the wall. */
    const roomFor = (x: number, z: number, sin: number, cos: number) => {
        const limit = frame3d.hall - WALL_GAP
        const a = sin * sin + cos * cos
        const b = x * sin + z * cos
        return a < 1e-6 ? limit : (Math.sqrt(Math.max(0, b * b - a * (x * x + z * z - limit * limit))) - b) / a
    }
    /** How far the picture has gone with him. */
    let gone: [x: number, z: number] | null = null
    const follow = (dt: number, hips: Vector3) => {
        if (!frame3d.follow) return
        // A little behind, so a quick step doesn't shake the picture.
        const f = 1 - Math.exp(-dt * 5)
        gone = gone ? [lerp(gone[0], hips.x, f), lerp(gone[1], hips.z, f)] : [hips.x, hips.z]
        hall.lightUp(frame3d.centre[0] + gone[0], frame3d.centre[2] + gone[1])
    }

    /** Moves the camera towards where it should be; false once it is there. */
    const moveCamera = (dt: number) => {
        const f = 1 - Math.exp(-dt * 6)
        const da = view.toAround - view.around
        const db = view.toAbove - view.above
        view.around += da * f
        view.above += db * f
        const { centre, width, height } = frame3d.from(view.around)
        const x = centre[0] + (gone?.[0] ?? 0)
        const z = centre[2] + (gone?.[1] ?? 0)
        const needed = Math.max(height / free, width / camera.aspect) / (2 * tan)
        const sin = Math.sin(view.around) * Math.cos(view.above)
        const cos = Math.cos(view.around) * Math.cos(view.above)
        const distance = Math.min(roomFor(x, z, sin, cos), needed * view.zoom)
        const y = lerp(centre[1], 0.3, smooth((view.above - 0.5) / 0.7))
        camera.position.set(x + sin * distance, Math.max(0.1, y + Math.sin(view.above) * distance), z + cos * distance)
        camera.lookAt(x, y, z)
        return Math.abs(da) + Math.abs(db) > 1e-3
    }

    /* ---------- the loop ---------- */

    let t = 0
    let speed = 1
    let playing = true
    let visible = true
    let disposed = false
    let frame = 0
    let lastFrame = 0
    let stale = true // something other than time changed since the last picture

    const draw = (now: number) => {
        frame = 0
        if (disposed || !visible) return
        const elapsed = lastFrame ? now - lastFrame : 0
        // 2 ms of slack: a 60 Hz screen never hits its own interval exactly.
        if (lastFrame && elapsed < 1000 / QUALITY[level].fps - 2) {
            frame = requestAnimationFrame(draw)
            return
        }
        lastFrame = now
        const dt = Math.min(0.05, elapsed / 1000)
        if (playing) t += dt * speed
        const at = motion.ball ? new Vector3(...motion.ball(t)) : null
        const skeleton = poseSkeleton(motion, t, at)
        follow(dt, skeleton.hips.at)
        const moving = moveCamera(dt)
        hall.pose(t)
        mannequin.pose(skeleton)
        for (const { motion: his, place, figure } of company) {
            figure.pose(poseSkeleton(his, t, at && place.worldToLocal(at.clone())))
        }
        props.pose(skeleton, t, camera)
        ball.pose(motion, t)
        path.pose(t, camera, skeleton)
        renderer.render(scene, camera)
        stale = false

        const lower = elapsed && playing ? watch(elapsed) : null
        if (lower !== null) {
            level = lower
            applyQuality()
            resize()
        }
        if (playing || moving || stale) frame = requestAnimationFrame(draw)
        else lastFrame = 0
    }

    function wake() {
        stale = true
        if (!frame && visible && !disposed) frame = requestAnimationFrame(draw)
    }

    /* ---------- touch and mouse ---------- */

    // The page still scrolls: `touch-action: pan-y` gives the browser every
    // vertical swipe, and only a sideways one arrives here.
    const pointers = new Map<number, [number, number]>()
    let pinch = 0
    const onDown = (e: PointerEvent) => {
        pointers.set(e.pointerId, [e.clientX, e.clientY])
        pinch = 0
        canvas.setPointerCapture?.(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
        const last = pointers.get(e.pointerId)
        if (!last) return
        const dx = e.clientX - last[0]
        const dy = e.clientY - last[1]
        pointers.set(e.pointerId, [e.clientX, e.clientY])
        if (pointers.size === 1) {
            view.around -= dx * 0.009
            view.above = clamp(view.above + dy * 0.006, -0.05, 1.4)
            view.toAround = view.around
            view.toAbove = view.above
            if (Math.abs(dx) > 1) onTurned()
        } else {
            const [a, b] = [...pointers.values()]
            const apart = Math.hypot(a[0] - b[0], a[1] - b[1])
            if (pinch && apart) view.zoom = clamp((view.zoom * pinch) / apart, 0.5, 1.5)
            pinch = apart
        }
        wake()
    }
    const onUp = (e: PointerEvent) => {
        pointers.delete(e.pointerId)
        pinch = 0
    }
    canvas.addEventListener("pointerdown", onDown)
    canvas.addEventListener("pointermove", onMove)
    canvas.addEventListener("pointerup", onUp)
    canvas.addEventListener("pointercancel", onUp)

    const onContextLost = (e: Event) => {
        e.preventDefault()
        dispose()
        onLost("context")
    }
    canvas.addEventListener("webglcontextlost", onContextLost)

    const sizes = new ResizeObserver(resize)
    sizes.observe(host)

    /* ---------- the end ---------- */

    const self = {
        release() {
            dispose()
            onLost("replaced")
        },
    }
    current = self

    function dispose() {
        if (disposed) return
        disposed = true
        if (current === self) current = null
        cancelAnimationFrame(frame)
        sizes.disconnect()
        canvas.removeEventListener("webglcontextlost", onContextLost)
        const materials = new Set<Material>()
        scene.traverse((o) => {
            if (!(o instanceof Mesh)) return
            o.geometry.dispose()
            if (o instanceof InstancedMesh) o.dispose()
            for (const m of [o.material, o.customDepthMaterial].flat()) if (m) materials.add(m as Material)
        })
        for (const material of materials) {
            ;(material as Material & { map?: Texture | null }).map?.dispose()
            material.dispose()
        }
        hall.dispose()
        hall.sun.shadow.dispose()
        renderer.dispose()
        // Frees the graphics memory now, not whenever the browser gets to it.
        if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
        canvas.remove()
    }

    applyQuality()
    resize()
    wake()

    return {
        setVisible(next) {
            if (visible === next) return
            visible = next
            lastFrame = 0
            if (visible) wake()
        },
        setPlaying(next) {
            playing = next
            wake()
        },
        setSpeed(next) {
            speed = next
        },
        setView(next) {
            const [around, above] = VIEWS[next]
            // The short way round, however often it has been turned.
            view.toAround = around + Math.round((view.around - around) / (Math.PI * 2)) * Math.PI * 2
            view.toAbove = above
            view.zoom = 1
            wake()
        },
        dispose,
    }
}
