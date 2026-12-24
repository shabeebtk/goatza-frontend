"use client"

/**
 * How an exercise is done, shown the way it is shot: a short looping clip, a
 * YouTube segment, a photo, or a drill in 3D (`DrillPlayer`). Tabs when there
 * is more than one ("Front", "Side"…). The box keeps the media's own shape
 * (16:9 when unknown; a 3D drill has a tall one of its own), so nothing jumps
 * as it loads.
 *
 * A clip plays only while its tab is active and at least half of it is on
 * screen (one IntersectionObserver per player). It is muted, looping and
 * inline, with a BARE `muted` attribute like every video in the app, and it is
 * deliberately NOT bound to the sound store: a technique clip has nothing
 * worth hearing, and unmuting it would unmute the feed. It is exempt from the
 * playback guard (`data-playback-exempt`) so it never pauses, or is paused by,
 * a video elsewhere. Reduced data or reduced motion: the poster and a play
 * button, nothing fetched until the tap.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Icon } from "@iconify/react"

import MediaLoading from "@/shared/components/ui/MediaLoading/MediaLoading"
import { useVideoLoading } from "@/shared/hooks/useVideoLoading"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { PLAYBACK_EXEMPT_ATTR, prefersReducedData, whenFirstFrame } from "@/shared/media/playback"

import type { ExerciseMedia } from "../../types"
import DrillPlayer from "../DrillPlayer/DrillPlayer"
import { loadYouTubeApi, type YouTubePlayer } from "./youtubeApi"
import styles from "./ExerciseMediaPlayer.module.css"

const VISIBLE_RATIO = 0.5
const SEGMENT_POLL_MS = 250

const noopSubscribe = () => () => {}

/** Reduced data or reduced motion: nothing starts on its own. */
function useHoldStill(): boolean {
    const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
    const reducedData = useSyncExternalStore(noopSubscribe, prefersReducedData, () => false)
    return reducedMotion || reducedData
}

/** At least half of the element on screen. */
function useHalfVisible(ref: React.RefObject<HTMLElement | null>): boolean {
    const [visible, setVisible] = useState(false)
    useEffect(() => {
        const el = ref.current
        if (!el || typeof IntersectionObserver === "undefined") return
        const observer = new IntersectionObserver(
            ([entry]) => setVisible(entry.intersectionRatio >= VISIBLE_RATIO),
            { threshold: [0, VISIBLE_RATIO, 1] }
        )
        observer.observe(el)
        return () => observer.disconnect()
    }, [ref])
    return visible
}

const tabLabel = (item: ExerciseMedia, index: number) =>
    item.label ||
    (item.kind === "animation" ? "3D" : item.kind === "image" ? `Photo ${index + 1}` : `Video ${index + 1}`)

const TAB_ICONS: Record<string, string> = { image: "mdi:image-outline", animation: "mdi:rotate-3d-variant" }

/** Something this version of the app can show. */
const usable = (item: ExerciseMedia) => {
    if (item.kind === "youtube") return Boolean(item.youtube_id)
    if (item.kind === "animation") return item.animation !== null
    return Boolean(item.url)
}

export const youtubeWatchUrl = (item: Pick<ExerciseMedia, "youtube_id" | "start_seconds" | "source_url">) =>
    item.source_url ||
    `https://www.youtube.com/watch?v=${item.youtube_id}${item.start_seconds ? `&t=${Math.floor(item.start_seconds)}s` : ""}`

export default function ExerciseMediaPlayer({
    media,
    name,
    fallbackThumb,
}: {
    media: ExerciseMedia[]
    name: string
    fallbackThumb?: string | null
}) {
    const [activeIndex, setActiveIndex] = useState(0)
    const boxRef = useRef<HTMLDivElement>(null)
    const visible = useHalfVisible(boxRef)
    const holdStill = useHoldStill()

    const items = media.filter(usable)
    if (items.length === 0) {
        if (!fallbackThumb) return null
        return (
            <div className={styles.box} style={{ aspectRatio: "16 / 9" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className={styles.fill} src={fallbackThumb} alt={name} loading="lazy" decoding="async" />
            </div>
        )
    }

    const index = Math.min(activeIndex, items.length - 1)
    const active = items[index]
    const ratio = active.width && active.height ? `${active.width} / ${active.height}` : "16 / 9"

    return (
        <div className={styles.player}>
            {items.length > 1 && (
                <div className={styles.tabs} role="tablist" aria-label={`${name} media`}>
                    {items.map((item, i) => (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            id={`media-tab-${item.id}`}
                            aria-selected={i === index}
                            aria-controls={`media-panel-${item.id}`}
                            className={styles.tab}
                            onClick={() => setActiveIndex(i)}
                        >
                            <Icon
                                icon={TAB_ICONS[item.kind] ?? "mdi:play-circle-outline"}
                                width={16}
                                height={16}
                                aria-hidden="true"
                            />
                            {tabLabel(item, i)}
                        </button>
                    ))}
                </div>
            )}

            <div
                ref={boxRef}
                className={styles.box}
                data-kind={active.kind}
                style={active.kind === "animation" ? undefined : { aspectRatio: ratio }}
            >
                {items.map((item, i) => {
                    const isActive = i === index
                    return (
                        <div
                            key={item.id}
                            id={`media-panel-${item.id}`}
                            role={items.length > 1 ? "tabpanel" : undefined}
                            aria-labelledby={items.length > 1 ? `media-tab-${item.id}` : undefined}
                            className={styles.panel}
                            hidden={!isActive}
                        >
                            {item.kind === "youtube" ? (
                                // Only the active segment holds a player: an iframe is heavy.
                                isActive ? (
                                    <YouTubeItem item={item} name={name} visible={visible} holdStill={holdStill} />
                                ) : null
                            ) : item.kind === "animation" && item.animation ? (
                                <DrillPlayer
                                    animation={item.animation}
                                    name={name}
                                    posterUrl={item.poster_url}
                                    active={isActive}
                                    visible={visible}
                                    holdStill={holdStill}
                                />
                            ) : item.kind === "image" ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    className={styles.fill}
                                    src={item.url ?? ""}
                                    alt={item.label ? `${name}, ${item.label}` : name}
                                    loading="lazy"
                                    decoding="async"
                                />
                            ) : (
                                <VideoItem
                                    item={item}
                                    name={name}
                                    active={isActive}
                                    visible={visible}
                                    holdStill={holdStill}
                                />
                            )}
                        </div>
                    )
                })}
            </div>

            {active.draft && <p className={styles.draft}>Not live yet. Only staff can see this.</p>}

            {active.kind === "youtube" && (
                <p className={styles.credit}>
                    <a href={youtubeWatchUrl(active)} target="_blank" rel="noopener noreferrer">
                        Video: {active.credit ? `${active.credit} · ` : ""}YouTube
                    </a>
                </p>
            )}
        </div>
    )
}

function PlayButton({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <button type="button" className={styles.playBtn} onClick={onClick} aria-label={label}>
            <Icon icon="mdi:play" width={32} height={32} aria-hidden="true" />
        </button>
    )
}

function VideoItem({
    item,
    name,
    active,
    visible,
    holdStill,
}: {
    item: ExerciseMedia
    name: string
    active: boolean
    visible: boolean
    holdStill: boolean
}) {
    const videoRef = useRef<HTMLVideoElement>(null)
    const [started, setStarted] = useState(false)
    const [blocked, setBlocked] = useState(false)
    const [hasFrame, setHasFrame] = useState(false)

    // Held still until the reader asks; a refused play() asks them too.
    const waitsForTap = (holdStill || blocked) && !started
    const mounted = !holdStill || started
    const shouldPlay = active && visible && !waitsForTap

    useEffect(() => {
        const video = videoRef.current
        if (!video) return
        if (!shouldPlay) {
            video.pause()
            return
        }
        const cancel = whenFirstFrame(video, () => setHasFrame(true))
        video.play().catch(() => setBlocked(true))
        return cancel
    }, [shouldPlay])

    const loading = useVideoLoading(videoRef, { wanted: shouldPlay, hasFrame })

    return (
        <>
            {item.poster_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.fill} src={item.poster_url} alt="" loading="lazy" decoding="async" />
            )}
            {mounted && (
                <video
                    ref={videoRef}
                    className={styles.video}
                    data-shown={hasFrame ? "" : undefined}
                    src={item.url ?? undefined}
                    poster={item.poster_url ?? undefined}
                    preload={active ? "auto" : "metadata"}
                    muted
                    loop
                    playsInline
                    aria-label={item.label ? `${name}, ${item.label}` : name}
                    {...{ [PLAYBACK_EXEMPT_ATTR]: "" }}
                />
            )}
            <MediaLoading active={loading} />
            {waitsForTap && (
                <PlayButton
                    label={`Play ${name}`}
                    onClick={() => {
                        setStarted(true)
                        setBlocked(false)
                    }}
                />
            )}
        </>
    )
}

function YouTubeItem({
    item,
    name,
    visible,
    holdStill,
}: {
    item: ExerciseMedia
    name: string
    visible: boolean
    holdStill: boolean
}) {
    const hostRef = useRef<HTMLDivElement>(null)
    const playerRef = useRef<YouTubePlayer | null>(null)
    const visibleRef = useRef(visible)
    const [started, setStarted] = useState(false)
    const [ready, setReady] = useState(false)
    const [failed, setFailed] = useState(false)

    const videoId = item.youtube_id as string
    const start = Math.max(0, Math.floor(item.start_seconds ?? 0))
    const end = item.end_seconds != null && item.end_seconds > start ? item.end_seconds : null
    const wanted = !holdStill || started

    useEffect(() => {
        visibleRef.current = visible
        const player = playerRef.current
        if (!player || !ready) return
        if (visible) player.playVideo()
        else player.pauseVideo()
    }, [visible, ready])

    useEffect(() => {
        if (!wanted || failed) return
        const host = hostRef.current
        if (!host) return
        let cancelled = false
        let poll: number | null = null
        // YouTube replaces the element it is given, so it gets one React
        // does not manage.
        const mount = document.createElement("div")
        host.appendChild(mount)

        const restart = (player: YouTubePlayer) => {
            player.seekTo(start, true)
            player.playVideo()
        }

        loadYouTubeApi()
            .then((YT) => {
                if (cancelled) return
                playerRef.current = new YT.Player(mount, {
                    host: "https://www.youtube-nocookie.com",
                    videoId,
                    width: "100%",
                    height: "100%",
                    playerVars: {
                        controls: 0,
                        mute: 1,
                        playsinline: 1,
                        rel: 0,
                        modestbranding: 1,
                        disablekb: 1,
                        fs: 0,
                        iv_load_policy: 3,
                        start,
                        ...(end != null ? { end: Math.ceil(end) } : {}),
                    },
                    events: {
                        onReady: ({ target }) => {
                            if (cancelled) return
                            target.mute()
                            if (visibleRef.current) target.playVideo()
                            setReady(true)
                            if (end != null) {
                                poll = window.setInterval(() => {
                                    if (target.getCurrentTime() >= end) restart(target)
                                }, SEGMENT_POLL_MS)
                            }
                        },
                        onStateChange: ({ data, target }) => {
                            if (data === YT.PlayerState.ENDED) restart(target)
                        },
                        onError: () => {
                            if (!cancelled) setFailed(true)
                        },
                    },
                })
            })
            .catch(() => {
                if (!cancelled) setFailed(true)
            })

        return () => {
            cancelled = true
            if (poll != null) window.clearInterval(poll)
            try {
                playerRef.current?.destroy()
            } catch {
                // Already gone with its iframe.
            }
            playerRef.current = null
            mount.remove()
        }
    }, [wanted, failed, videoId, start, end])

    const facade = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

    return (
        <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.fill} src={facade} alt="" loading="lazy" decoding="async" />
            {!failed && (
                <div
                    ref={hostRef}
                    className={styles.youtube}
                    data-shown={ready ? "" : undefined}
                    aria-label={item.label ? `${name}, ${item.label}` : name}
                />
            )}
            <MediaLoading active={wanted && !ready && !failed} />
            {failed ? (
                <a
                    className={styles.watchLink}
                    href={youtubeWatchUrl(item)}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <Icon icon="mdi:youtube" width={20} height={20} aria-hidden="true" />
                    Watch on YouTube
                </a>
            ) : (
                !wanted && <PlayButton label={`Play ${name}`} onClick={() => setStarted(true)} />
            )}
        </>
    )
}
