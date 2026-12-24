"use client"

/**
 * A drill in 3D: watch it from the front, the side, behind or above, slow it
 * down, turn it with a finger.
 *
 * The 3D engine (three.js, about 150 KB) is fetched only when a drill that needs
 * it is first on screen, and never under reduced motion or reduced data until
 * the tap. Off screen it stops; in a tab that is not the active one it is taken
 * down, because a phone allows only a few 3D canvases.
 *
 * What can go wrong ends in the poster, never in an error: a phone without 3D
 * says so, a failed download offers a retry, and when the system takes the
 * graphics away (iOS does, in the background) the player is built again.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { Icon } from "@iconify/react"

import MediaLoading from "@/shared/components/ui/MediaLoading/MediaLoading"

import { DRILL_VIEWS, type DrillAnimation, type DrillView } from "../../drillAnimation"
import type { DrillPlayer as Engine } from "./engine/player"
import styles from "./DrillPlayer.module.css"

const VIEW_NAMES: Record<DrillView, string> = { front: "Front", side: "Side", back: "Behind", top: "Top" }
const SLOW = 0.45
/** The controls at the bottom, with their margins. Matches `.bar` in the stylesheet. */
const CONTROLS_HEIGHT = 64
/** The system may take the graphics away now and then; a phone that keeps doing it can't show this. */
const MAX_LOSSES = 3

type Problem = "unsupported" | "download"

/** Runs once the page is in front of the user: a 3D canvas can't be made in the background. */
function whenPageShown(run: () => void): () => void {
    if (!document.hidden) {
        run()
        return () => {}
    }
    const onChange = () => {
        if (document.hidden) return
        document.removeEventListener("visibilitychange", onChange)
        run()
    }
    document.addEventListener("visibilitychange", onChange)
    return () => document.removeEventListener("visibilitychange", onChange)
}

export default function DrillPlayer({
    animation,
    name,
    posterUrl,
    active,
    visible,
    holdStill,
}: {
    animation: DrillAnimation
    name: string
    posterUrl?: string | null
    /** Its tab is the chosen one. */
    active: boolean
    /** At least half of it is on screen. */
    visible: boolean
    /** Reduced motion or reduced data: wait for a tap. */
    holdStill: boolean
}) {
    const hostRef = useRef<HTMLDivElement>(null)
    const engineRef = useRef<Engine | null>(null)
    const lossesRef = useRef(0)

    const [tapped, setTapped] = useState(false)
    const [replaced, setReplaced] = useState(false)
    const [seen, setSeen] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const [readyAttempt, setReadyAttempt] = useState<string | null>(null)
    const [problem, setProblem] = useState<Problem | null>(null)

    const [playing, setPlaying] = useState(true)
    const [slow, setSlow] = useState(false)
    const [view, setView] = useState<DrillView | null>(animation.view)

    // Latched during render: once it has been on screen it is kept, only paused.
    if (visible && active && !seen) setSeen(true)

    const waitsForTap = (holdStill && !tapped) || replaced
    const wanted = active && seen && !waitsForTap && problem === null

    // By content: a refetch hands over an equal animation in a new object.
    const data = useMemo(() => JSON.stringify(animation), [animation])
    const key = `${attempt}:${data}`
    const ready = wanted && readyAttempt === key

    // What a new engine starts with, whenever it is made.
    const startRef = useRef({ playing, slow, view, visible })
    useEffect(() => {
        startRef.current = { playing, slow, view, visible }
    })

    useEffect(() => {
        if (!wanted) return
        const host = hostRef.current
        if (!host) return
        let cancelled = false

        const build = async () => {
            const engineModule = await import("./engine/player").catch(() => null)
            if (cancelled) return
            if (!engineModule) {
                setProblem("download")
                return
            }
            const start = startRef.current
            const drill = JSON.parse(data) as DrillAnimation
            try {
                const engine = engineModule.createDrillPlayer({
                    host,
                    animation: drill,
                    view: start.view ?? drill.view,
                    covered: CONTROLS_HEIGHT,
                    onTurned: () => setView(null),
                    onLost: (why) => {
                        engineRef.current = null
                        if (why === "replaced") {
                            setReplaced(true)
                            return
                        }
                        lossesRef.current += 1
                        if (lossesRef.current >= MAX_LOSSES) setProblem("unsupported")
                        else setAttempt((n) => n + 1)
                    },
                })
                engine.setSpeed(start.slow ? SLOW : 1)
                engine.setPlaying(start.playing)
                engine.setVisible(start.visible)
                engineRef.current = engine
                setReadyAttempt(key)
            } catch {
                setProblem("unsupported")
            }
        }

        const stopWaiting = whenPageShown(() => void build())
        return () => {
            cancelled = true
            stopWaiting()
            engineRef.current?.dispose()
            engineRef.current = null
            setReadyAttempt(null)
        }
    }, [wanted, data, key])

    useEffect(() => engineRef.current?.setVisible(visible), [visible, ready])
    useEffect(() => engineRef.current?.setPlaying(playing), [playing, ready])
    useEffect(() => engineRef.current?.setSpeed(slow ? SLOW : 1), [slow, ready])

    return (
        <div className={styles.root}>
            {posterUrl && !ready && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.poster} src={posterUrl} alt="" loading="lazy" decoding="async" />
            )}
            <div
                ref={hostRef}
                className={styles.canvas}
                data-shown={ready ? "" : undefined}
                role="img"
                aria-label={`${name}, shown in 3D`}
            />
            <MediaLoading active={wanted && !ready} />

            {ready && (
                <>
                    <button
                        type="button"
                        className={styles.slow}
                        aria-pressed={slow}
                        onClick={() => setSlow((on) => !on)}
                    >
                        Slow
                    </button>
                    <div className={styles.bar}>
                        <button
                            type="button"
                            className={styles.play}
                            onClick={() => setPlaying((on) => !on)}
                            aria-label={playing ? "Pause" : "Play"}
                        >
                            <Icon icon={playing ? "mdi:pause" : "mdi:play"} width={24} height={24} aria-hidden="true" />
                        </button>
                        <div className={styles.views} role="group" aria-label="Camera angle">
                            {DRILL_VIEWS.map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    className={styles.view}
                                    aria-pressed={view === option}
                                    onClick={() => {
                                        setView(option)
                                        engineRef.current?.setView(option)
                                    }}
                                >
                                    {VIEW_NAMES[option]}
                                </button>
                            ))}
                        </div>
                    </div>
                </>
            )}

            {active && waitsForTap && problem === null && (
                <button
                    type="button"
                    className={styles.start}
                    aria-label={`Play ${name}`}
                    onClick={() => {
                        setTapped(true)
                        setReplaced(false)
                    }}
                >
                    <Icon icon="mdi:play" width={32} height={32} aria-hidden="true" />
                </button>
            )}

            {problem === "unsupported" && <p className={styles.note}>This device can&apos;t show the 3D view.</p>}
            {problem === "download" && (
                <button type="button" className={styles.note} onClick={() => setProblem(null)}>
                    Couldn&apos;t load the 3D view. Try again
                </button>
            )}
        </div>
    )
}
