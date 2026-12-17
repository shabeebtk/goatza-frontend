"use client"

/**
 * HighlightViewer — story-style full-screen player (HIGHLIGHTS_SPEC.md §3).
 *
 * Exactly ONE <video> ever plays. A second, hidden <video preload="auto"> warms
 * the next clip so a swipe starts instantly without a second stream competing
 * for bandwidth.
 *
 * Navigation state changes go through `go()`, never through an effect — the
 * progress bar has to reset in the same tick as the index or the new clip
 * inherits the old clip's fill.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Icon } from "@iconify/react"

import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useAdaptiveVideo } from "@/shared/hooks/useAdaptiveVideo"
import { useVideoSound } from "@/shared/hooks/useVideoSound"
import { hlsSrc, posterSrc, videoSrc } from "@/shared/services/mediaDelivery"
import { useDeleteHighlight } from "../../hooks/useHighlights"
import { useHighlightViews } from "../../hooks/useHighlightViews"
import { VISIBILITY_META } from "../../visibilityMeta"
import type { Highlight } from "../../types"
import styles from "./HighlightViewer.module.css"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useHtmlFlag } from "@/shared/hooks/useHtmlFlag"
import { useSuspendPlayback } from "@/shared/media/playback"
import {
    BackdropTransition,
    FadeTransition,
    ModalTransition,
    OverlayPresence,
    useOverlayExiting,
} from "@/shared/components/ui/Overlay"

export type HighlightViewerOwner = {
    username: string
    name?: string
    profilePhoto?: string
    /** e.g. "Striker" */
    position?: string | null
    /** e.g. "Football" */
    sport?: string | null
}

type HighlightViewerProps = {
    clips: Highlight[]
    startIndex?: number
    owner: HighlightViewerOwner
    /** Owner of the rail, acting as themselves — unlocks the per-clip menu. */
    isOwner?: boolean
    onClose: () => void
    /**
     * Pipeline mode (recruiter review, §3): what to do when the viewer runs off
     * either end of THIS player's reel. Supplied by HighlightPipelineViewer to
     * roll onto the next/previous applicant; without them the viewer just closes
     * at the end, which is what a profile rail wants.
     */
    onExhausted?: () => void
    onPrevExhausted?: () => void
    /** Quick actions (view profile / message / shortlist) under the header. */
    headerActions?: React.ReactNode
    /** Covers the video — used for the between-players interstitial. */
    interstitial?: React.ReactNode
    /**
     * Fade in and out (default; the caller mounts it in an OverlayPresence).
     * False in pipeline mode: HighlightPipelineViewer remounts the viewer for
     * every player, and a fade-in there would show the page underneath
     * between two players.
     */
    fade?: boolean
}

/** How long a press must last to mean "pause" rather than "tap". */
const HOLD_MS = 180
/** Swipe thresholds (px). */
const SWIPE_X = 48
const SWIPE_DOWN = 90

export default function HighlightViewer({
    clips,
    startIndex = 0,
    owner,
    isOwner = false,
    onClose,
    onExhausted,
    onPrevExhausted,
    headerActions,
    interstitial,
    fade = true,
}: HighlightViewerProps) {
    const { show: showToast } = useToast()
    const [index, setIndex] = useState(() =>
        Math.min(Math.max(startIndex, 0), Math.max(clips.length - 1, 0))
    )
    const [progress, setProgress] = useState(0)
    const [paused, setPaused] = useState(false)
    const [menuOpen, setMenuOpen] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)

    const videoRef = useRef<HTMLVideoElement | null>(null)
    // Sound is GLOBAL (src/store/sound.store.ts): arrive here from an unmuted
    // feed video and the clip plays with sound, and muting here carries back.
    const { muted, toggleMuted, applyMuted, mutedRef, reportBlocked } =
        useVideoSound(videoRef)
    const dialogRef = useRef<HTMLDivElement | null>(null)
    const holdTimerRef = useRef<number | null>(null)
    const heldRef = useRef(false)
    const pointerStartRef = useRef<{ x: number; y: number } | null>(null)
    /** Clips whose video failed — skipped instead of dead-ending the rail. */
    const brokenRef = useRef<Set<string>>(new Set())

    const remove = useDeleteHighlight()
    const { markViewed, cancelPendingView } = useHighlightViews({
        enabled: !isOwner,
    })

    // An index can outlive its clip (the owner just deleted it), so clamp on
    // every render rather than trusting state.
    const safeIndex = Math.min(index, Math.max(clips.length - 1, 0))
    const clip: Highlight | undefined = clips[safeIndex]
    const nextClip: Highlight | undefined = clips[safeIndex + 1]

    // The stored object IS the clip that plays — nothing is transcoded on
    // delivery any more, so this just reads the field.
    const clipSrc = useMemo(() => (clip ? videoSrc(clip) : ""), [clip])

    // Adaptive streaming is parked: `hlsSrc()` is always "", which
    // useAdaptiveVideo reads as "mp4 only" and returns on before importing
    // hls.js. Kept as a prop so re-enabling it later is a one-line change.
    const clipHlsSrc = hlsSrc()

    // Owns video.src (hence no src attribute below): hls.js attaches through
    // MediaSource, which a React-controlled src would fight every render.
    const { canFallBackRef } = useAdaptiveVideo(videoRef, {
        hlsSrc: clipHlsSrc,
        mp4Src: clipSrc,
    })

    // ── navigation ─────────────────────────────────────────────

    const go = useCallback(
        (nextIndex: number) => {
            setIndex(nextIndex)
            setProgress(0)
            setPaused(false)
            setMenuOpen(false)
        },
        []
    )

    // Fading out: a clip that ends now, a late key or a failed load must not
    // close it again or roll on to the next player behind the reader's back.
    const exiting = useOverlayExiting()
    // Re-opened mid-fade: motion brings back THIS element with the new
    // startIndex, so start on that clip as a fresh mount would.
    const [wasExiting, setWasExiting] = useState(exiting)
    if (wasExiting !== exiting) {
        setWasExiting(exiting)
        if (!exiting) {
            setIndex(Math.min(Math.max(startIndex, 0), Math.max(clips.length - 1, 0)))
            setProgress(0)
            setPaused(false)
        }
    }

    const goNext = useCallback(() => {
        if (exiting) return
        if (safeIndex >= clips.length - 1) {
            // Pipeline mode rolls onto the next applicant; otherwise we're done.
            if (onExhausted) onExhausted()
            else onClose()
            return
        }
        go(safeIndex + 1)
    }, [clips.length, go, onClose, onExhausted, safeIndex, exiting])

    const goPrev = useCallback(() => {
        if (exiting) return
        if (safeIndex <= 0) {
            onPrevExhausted?.()
            return
        }
        go(safeIndex - 1)
    }, [go, onPrevExhausted, safeIndex, exiting])

    // ── mount effects: scroll lock, focus trap, keyboard ───────

    useBodyScrollLock()
    useSuspendPlayback()
    // Covers the mobile bars: the toasts stop offsetting themselves by them.
    useHtmlFlag("chrome-covered")

    useEffect(() => {
        const previouslyFocused = document.activeElement as HTMLElement | null

        // Move focus in so Esc/arrows work without a click first.
        dialogRef.current?.focus()

        return () => {
            previouslyFocused?.focus?.()
        }
    }, [])

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (exiting) return
            switch (e.key) {
                case "Escape":
                    e.preventDefault()
                    onClose()
                    break
                case "ArrowRight":
                    e.preventDefault()
                    goNext()
                    break
                case "ArrowLeft":
                    e.preventDefault()
                    goPrev()
                    break
                case " ":
                case "k":
                    e.preventDefault()
                    setPaused((p) => !p)
                    break
                case "m":
                    e.preventDefault()
                    toggleMuted()
                    break
                case "Tab": {
                    // Focus trap — keep Tab inside the overlay.
                    const root = dialogRef.current
                    if (!root) return
                    const focusable = root.querySelectorAll<HTMLElement>(
                        'button:not([disabled]), [href], video, [tabindex]:not([tabindex="-1"])'
                    )
                    if (focusable.length === 0) return
                    const first = focusable[0]
                    const last = focusable[focusable.length - 1]
                    if (e.shiftKey && document.activeElement === first) {
                        e.preventDefault()
                        last.focus()
                    } else if (!e.shiftKey && document.activeElement === last) {
                        e.preventDefault()
                        first.focus()
                    }
                    break
                }
                default:
                    break
            }
        }

        document.addEventListener("keydown", onKey)
        return () => document.removeEventListener("keydown", onKey)
    }, [goNext, goPrev, onClose, toggleMuted, exiting])

    // Nothing left to show (last clip deleted) → leave.
    useEffect(() => {
        if (clips.length === 0) onClose()
    }, [clips.length, onClose])

    // ── playback: one video, driven by index/paused/muted ──────

    useEffect(() => {
        const video = videoRef.current
        if (!video || !clipSrc) return

        // The property, before play() — the policy check reads it, and
        // useVideoSound's own effect may not have run for this element yet on
        // the first render after a clip swap.
        applyMuted(muted)

        if (paused) {
            video.pause()
            return
        }

        void video.play().catch(() => {
            // Refused because the store says unmuted and this tab has not seen
            // a gesture yet. Sound loses to playback, app-wide.
            if (video.muted) return
            applyMuted(true)
            reportBlocked()
            void video.play().catch(() => undefined)
        })
    }, [clipSrc, paused, muted, applyMuted, reportBlocked])

    // Count the view once the clip has actually stayed on screen.
    useEffect(() => {
        if (!clip) return
        markViewed(clip.id)
        return () => cancelPendingView()
    }, [clip, markViewed, cancelPendingView])

    // Warm the next poster so the swipe has an image ready even before the
    // hidden <video> reports metadata.
    useEffect(() => {
        const nextPoster = posterSrc(nextClip)
        if (!nextPoster) return
        const img = new Image()
        img.src = nextPoster
    }, [nextClip?.thumbnail_url])

    // ── video element callbacks ────────────────────────────────

    const onTimeUpdate = useCallback(() => {
        const video = videoRef.current
        if (!video || !video.duration || !Number.isFinite(video.duration)) return
        setProgress(Math.min(1, video.currentTime / video.duration))
    }, [])

    const onError = useCallback(() => {
        if (!clip) return
        // On iOS, native HLS reports a missing manifest as a real element error
        // — and during rollout that just means this clip predates the HLS
        // backfill. The hook is about to swap in the mp4, so skipping the clip
        // and telling the viewer it is broken would both be wrong.
        if (canFallBackRef.current) return
        if (brokenRef.current.has(clip.id)) return
        brokenRef.current.add(clip.id)

        showToast({ title: "That clip could not be played — skipping.", variant: "error" })
        goNext()
    }, [clip, goNext, canFallBackRef, showToast])

    // ── press / swipe gestures ────────────────────────────────

    const clearHold = useCallback(() => {
        if (holdTimerRef.current !== null) {
            window.clearTimeout(holdTimerRef.current)
            holdTimerRef.current = null
        }
    }, [])

    useEffect(() => () => clearHold(), [clearHold])

    const onPointerDown = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            pointerStartRef.current = { x: e.clientX, y: e.clientY }
            heldRef.current = false
            clearHold()
            holdTimerRef.current = window.setTimeout(() => {
                heldRef.current = true
                setPaused(true)
            }, HOLD_MS)
        },
        [clearHold]
    )

    const onPointerUp = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            clearHold()

            const start = pointerStartRef.current
            pointerStartRef.current = null

            // Resume from a hold-to-pause.
            if (heldRef.current) {
                heldRef.current = false
                setPaused(false)
                return
            }

            if (!start) return

            const dx = e.clientX - start.x
            const dy = e.clientY - start.y

            if (dy > SWIPE_DOWN && Math.abs(dy) > Math.abs(dx)) {
                onClose()
                return
            }
            if (Math.abs(dx) > SWIPE_X) {
                if (dx < 0) goNext()
                else goPrev()
                return
            }

            // A plain tap toggles sound — the clip starts muted by policy, so
            // the first tap is how you hear it. Applied to the element in the
            // same tick as the store write: the tap IS the gesture the
            // autoplay policy is waiting for.
            applyMuted(!mutedRef.current)
            toggleMuted()
        },
        [applyMuted, clearHold, goNext, goPrev, mutedRef, onClose, toggleMuted]
    )

    const onPointerCancel = useCallback(() => {
        clearHold()
        pointerStartRef.current = null
        if (heldRef.current) {
            heldRef.current = false
            setPaused(false)
        }
    }, [clearHold])

    // ── owner actions ──────────────────────────────────────────

    const placeholder = useCallback(() => {
        setMenuOpen(false)
        showToast({
            title: "Managing highlights is coming next",
            message: "Editing the title and visibility lands with the manage screen.",
        })
    }, [showToast])

    const onConfirmDelete = useCallback(() => {
        if (!clip) return
        const wasLast = clips.length <= 1
        setConfirmDelete(false)
        setMenuOpen(false)
        remove.mutate(clip.id)
        // The rail owns the list; this component just stops pointing past its end.
        if (wasLast) onClose()
        else if (safeIndex >= clips.length - 1) go(Math.max(0, safeIndex - 1))
    }, [clip, clips.length, go, onClose, remove, safeIndex])

    if (!clip) return null

    const subtitle = [owner.position, owner.sport].filter(Boolean).join(" · ")
    const visibility = clip.visibility
        ? VISIBILITY_META[clip.visibility]
        : undefined

    return createPortal(
        <ViewerRoot
            fade={fade}
            rootRef={dialogRef}
            label={`Highlights of ${owner.name || owner.username}`}
        >
            <div className={styles.stage}>
                {/* ── Segmented progress ── */}
                <div className={styles.segments} aria-hidden="true">
                    {clips.map((c, i) => (
                        <span key={c.id} className={styles.segment}>
                            <span
                                className={styles.segmentFill}
                                style={{
                                    transform: `scaleX(${
                                        i < safeIndex
                                            ? 1
                                            : i === safeIndex
                                              ? progress
                                              : 0
                                    })`,
                                }}
                            />
                        </span>
                    ))}
                </div>

                {/* ── Header ── */}
                <header className={styles.header}>
                  <div className={styles.headerTop}>
                    <Avatar
                        src={owner.profilePhoto}
                        initials={(owner.name || owner.username)
                            .slice(0, 2)
                            .toUpperCase()}
                        size="sm"
                    />
                    <div className={styles.identity}>
                        <span className={styles.name}>
                            {owner.name || owner.username}
                        </span>
                        {subtitle && (
                            <span className={styles.subtitle}>{subtitle}</span>
                        )}
                    </div>

                    {isOwner && visibility && (
                        <span className={styles.visibilityBadge}>
                            <Icon icon={visibility.icon} width={13} height={13} />
                            {visibility.label}
                        </span>
                    )}

                    {isOwner && (
                        <div className={styles.menuWrap}>
                            <button
                                type="button"
                                className={styles.iconBtn}
                                aria-label="Clip options"
                                aria-haspopup="menu"
                                aria-expanded={menuOpen}
                                onClick={() => setMenuOpen((o) => !o)}
                            >
                                <Icon icon="mdi:dots-vertical" width={20} height={20} />
                            </button>

                            <OverlayPresence>
                                {menuOpen && (
                                    <FadeTransition className={styles.menu} role="menu">
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={styles.menuItem}
                                            onClick={placeholder}
                                        >
                                            <Icon icon="mdi:pencil-outline" width={16} height={16} />
                                            Edit title
                                        </button>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={styles.menuItem}
                                            onClick={placeholder}
                                        >
                                            <Icon icon="mdi:eye-outline" width={16} height={16} />
                                            Change visibility
                                        </button>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={`${styles.menuItem} ${styles.menuItemDanger}`}
                                            onClick={() => {
                                                setMenuOpen(false)
                                                setConfirmDelete(true)
                                            }}
                                        >
                                            <Icon icon="mdi:trash-can-outline" width={16} height={16} />
                                            Delete clip
                                        </button>
                                    </FadeTransition>
                                )}
                            </OverlayPresence>
                        </div>
                    )}

                    <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label="Close highlights"
                        onClick={onClose}
                    >
                        <Icon icon="mdi:close" width={22} height={22} />
                    </button>
                  </div>

                  {/* Quick actions (recruiter surfaces) — a second header line so
                      they never squeeze the name on a phone. */}
                  {headerActions && (
                    <div className={styles.headerActions}>{headerActions}</div>
                  )}
                </header>

                {/* ── Video surface ── */}
                <div
                    className={styles.videoArea}
                    onPointerDown={onPointerDown}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerCancel}
                    onPointerLeave={onPointerCancel}
                >
                    <video
                        ref={videoRef}
                        key={clip.id}
                        className={styles.video}
                        // No src: useAdaptiveVideo attaches HLS or mp4 to the
                        // element itself. key={clip.id} still remounts per clip,
                        // so exactly one video is ever wired up.
                        poster={posterSrc(clip) || undefined}
                        autoPlay
                        // BARE `muted`, never muted={muted}: the server-
                        // rendered markup and first client paint must always
                        // be muted, and useVideoSound sets the property after
                        // mount.
                        muted
                        playsInline
                        preload="auto"
                        onTimeUpdate={onTimeUpdate}
                        onEnded={goNext}
                        onError={onError}
                    />

                    {/* Next clip buffered, never a second stream playing. */}
                    {nextClip && (
                        <video
                            className={styles.preload}
                            src={videoSrc(nextClip)}
                            // `auto`, not `metadata`: a clip is capped at 90s and
                            // encoded client-side before upload, so buffering the
                            // next one costs little and makes a swipe start on
                            // the first frame instead of a spinner.
                            preload="auto"
                            // UNCONDITIONALLY muted, and deliberately NOT
                            // bound to the sound store: this is a warm-up
                            // element that must never emit audio, global
                            // unmute or not.
                            muted
                            playsInline
                            tabIndex={-1}
                            aria-hidden="true"
                        />
                    )}

                    {paused && (
                        <span className={styles.pausedBadge} aria-hidden="true">
                            <Icon icon="mdi:pause" width={30} height={30} />
                        </span>
                    )}

                    {muted && (
                        <span className={styles.mutedHint}>
                            <Icon icon="mdi:volume-off" width={15} height={15} />
                            Tap for sound
                        </span>
                    )}

                    {clip.title && (
                        <p className={styles.clipTitle}>{clip.title}</p>
                    )}

                    {interstitial}
                </div>

                {/* ── Desktop arrows ── */}
                <button
                    type="button"
                    className={`${styles.nav} ${styles.navPrev}`}
                    aria-label="Previous clip"
                    onClick={goPrev}
                    disabled={safeIndex === 0 && !onPrevExhausted}
                >
                    <Icon icon="mdi:chevron-left" width={26} height={26} />
                </button>
                <button
                    type="button"
                    className={`${styles.nav} ${styles.navNext}`}
                    aria-label="Next clip"
                    onClick={goNext}
                >
                    <Icon icon="mdi:chevron-right" width={26} height={26} />
                </button>
            </div>

            <OverlayPresence>
                {confirmDelete && (
                    <BackdropTransition kind="modal" className={styles.confirmBackdrop}>
                        <ModalTransition className={styles.confirmCard}>
                            <h3 className={styles.confirmTitle}>Delete this clip?</h3>
                            <p className={styles.confirmText}>
                                It will be removed from your highlights. This frees a slot
                                towards your 10.
                            </p>
                            <div className={styles.confirmActions}>
                                <button
                                    type="button"
                                    className={styles.confirmKeep}
                                    onClick={() => setConfirmDelete(false)}
                                >
                                    Keep
                                </button>
                                <button
                                    type="button"
                                    className={styles.confirmDelete}
                                    onClick={onConfirmDelete}
                                >
                                    Delete
                                </button>
                            </div>
                        </ModalTransition>
                    </BackdropTransition>
                )}
            </OverlayPresence>
        </ViewerRoot>,
        document.body
    )
}

/**
 * The full-screen root: a plain fade in and out (the caller mounts the viewer
 * in an OverlayPresence, so it stays up — scroll lock, chrome flag, focus —
 * until the fade has finished), or a plain div when `fade` is off.
 */
function ViewerRoot({
    fade,
    rootRef,
    label,
    children,
}: {
    fade: boolean
    rootRef: React.RefObject<HTMLDivElement | null>
    label: string
    children: React.ReactNode
}) {
    if (!fade) {
        return (
            <div
                className={styles.backdrop}
                role="dialog"
                aria-modal="true"
                aria-label={label}
                ref={rootRef}
                tabIndex={-1}
            >
                {children}
            </div>
        )
    }
    return (
        <FadeTransition
            rise={false}
            className={styles.backdrop}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            ref={rootRef}
            tabIndex={-1}
        >
            {children}
        </FadeTransition>
    )
}
