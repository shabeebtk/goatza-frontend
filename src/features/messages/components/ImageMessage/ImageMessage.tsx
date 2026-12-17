"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Icon } from "@iconify/react"

// The fullscreen viewer used to live here; it moved to shared/ and this file
// is a caller, not its owner. MediaLightbox is the post-viewer-style one —
// black full-bleed, pinch zoom, back-gesture close — which is what a chat
// photo should feel like.
import MediaLightbox from "@/shared/components/ImageLightbox/MediaLightbox"
import type { ChatMessage } from "../../hooks/useChatSocket"
import { thumbSrc } from "@/shared/services/mediaDelivery"
// Space is reserved from intrinsic dimensions so the image never causes layout
// shift while it loads. Shared with VideoMessage.
import { displaySize } from "../../utils/mediaBox"
import MediaUnavailableTile from "../MediaUnavailableTile/MediaUnavailableTile"
import styles from "./ImageMessage.module.css"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import {
    BackdropTransition,
    ModalTransition,
    OverlayPresence,
    useOverlayExiting,
} from "@/shared/components/ui/Overlay"

// ── Progress ring ─────────────────────────────────────────────

function ProgressRing({
    progress,
    spinning = false,
}: {
    progress: number
    /** The server is converting: a turning arc, not a count. */
    spinning?: boolean
}) {
    const r = 24
    const c = 2 * Math.PI * r
    const dash = spinning
        ? c * 0.75
        : c * (1 - Math.min(100, Math.max(0, progress)) / 100)
    return (
        <svg
            className={`${styles.ring} ${spinning ? styles.ringSpinning : ""}`}
            viewBox="0 0 56 56"
            width={56}
            height={56}
        >
            <circle className={styles.ringTrack} cx="28" cy="28" r={r} />
            <circle
                className={styles.ringFill}
                cx="28"
                cy="28"
                r={r}
                strokeDasharray={c}
                strokeDashoffset={dash}
            />
        </svg>
    )
}

// ── Cancel-upload confirmation ────────────────────────────────

function CancelConfirm({
    onKeep,
    onConfirm,
}: {
    onKeep: () => void
    onConfirm: () => void
}) {
    useBodyScrollLock()

    // Not again while the close animation plays (mounted in an OverlayPresence).
    const exiting = useOverlayExiting()
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !exiting) onKeep()
        }
        document.addEventListener("keydown", onKey)
        return () => {
            document.removeEventListener("keydown", onKey)
        }
    }, [onKeep, exiting])

    return createPortal(
        <BackdropTransition
            kind="modal"
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            aria-label="Cancel upload"
            onClick={onKeep}
        >
            <ModalTransition className={styles.confirmCard} onClick={(e) => e.stopPropagation()}>
                <span className={styles.confirmIcon}>
                    <Icon icon="mdi:close-circle-outline" width={26} height={26} />
                </span>
                <h3 className={styles.confirmTitle}>Cancel upload?</h3>
                <p className={styles.confirmText}>
                    This photo won&rsquo;t be sent.
                </p>
                <div className={styles.confirmActions}>
                    <button
                        type="button"
                        className={styles.confirmKeep}
                        onClick={onKeep}
                    >
                        Keep uploading
                    </button>
                    <button
                        type="button"
                        className={styles.confirmCancel}
                        onClick={onConfirm}
                    >
                        Cancel
                    </button>
                </div>
            </ModalTransition>
        </BackdropTransition>,
        document.body
    )
}

// ── ImageMessage ──────────────────────────────────────────────

interface ImageMessageProps {
    msg: ChatMessage
    isMine: boolean
    showTime: boolean
    timeLabel: string
    /** Read by the other participant — paints the ticks blue. */
    seen?: boolean
    onRetry?: () => void
    onRemove?: () => void
}

export default function ImageMessage({
    msg,
    isMine,
    showTime,
    timeLabel,
    seen,
    onRetry,
    onRemove,
}: ImageMessageProps) {
    const [viewerOpen, setViewerOpen] = useState(false)
    const [confirmCancel, setConfirmCancel] = useState(false)
    /** Addresses that have already failed to load in this bubble. */
    const [failedSrcs, setFailedSrcs] = useState<string[]>([])

    const isOptimistic = Boolean(msg.localPreviewUrl)
    const isUploading = Boolean(msg.pending) && !msg.failed
    const isFailed = Boolean(msg.failed)

    const { w, h, known } = displaySize(msg.media_width, msg.media_height)

    // Optimistic → local object URL (blob:, passed through verbatim). Server →
    // the 640px thumb OBJECT uploaded alongside the full image, falling back to
    // the full image for messages sent before thumbs existed.
    // Full-res only in the viewer, never in the bubble — unless the thumb will
    // not load, when the full image is the bubble's last try before the tile.
    const bubbleSrc = isOptimistic
        ? msg.localPreviewUrl!
        : [thumbSrc(msg), msg.media_url ?? ""].find(
              (src) => src && !failedSrcs.includes(src)
          )
    const fullSrc = msg.media_url || msg.localPreviewUrl || ""

    const isUnavailable =
        Boolean(msg.media_unavailable) || (!isOptimistic && !bubbleSrc)

    const canOpen =
        !isOptimistic && !isFailed && !isUnavailable && Boolean(msg.media_url)

    const caption = msg.content?.trim()

    return (
        <div
            className={`${styles.row} ${isMine ? styles.rowMine : styles.rowTheirs}`}
        >
            <div className={styles.column}>
                <div
                    className={styles.imageWrap}
                    /* aspect-ratio (not a fixed height) so the box stays
                       correctly proportioned when `.column`'s max-width clamps
                       it on narrow screens. */
                    style={{ width: w, aspectRatio: `${w} / ${h}` }}
                    role={canOpen ? "button" : undefined}
                    tabIndex={canOpen ? 0 : undefined}
                    onClick={canOpen ? () => setViewerOpen(true) : undefined}
                    onKeyDown={
                        canOpen
                            ? (e) => e.key === "Enter" && setViewerOpen(true)
                            : undefined
                    }
                    aria-label={canOpen ? "View photo" : undefined}
                >
                    {isUnavailable ? (
                        <MediaUnavailableTile />
                    ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={bubbleSrc}
                            alt=""
                            className={`${styles.image} ${
                                known ? "" : styles.imageContain
                            } ${isUploading ? styles.imageUploading : ""}`}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            onError={() => {
                                if (isOptimistic || !bubbleSrc) return
                                setFailedSrcs((failed) => [...failed, bubbleSrc])
                            }}
                        />
                    )}

                    {/* Uploading overlay — progress ring with a centered ✕ to
                        cancel (opens a confirmation first). */}
                    {isUploading && (
                        <div className={styles.overlay}>
                            <button
                                type="button"
                                className={styles.cancelRing}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    setConfirmCancel(true)
                                }}
                                aria-label="Cancel upload"
                            >
                                <ProgressRing
                                    progress={msg.uploadProgress ?? 0}
                                    spinning={Boolean(msg.processing)}
                                />
                                <span className={styles.cancelIcon}>
                                    <Icon icon="mdi:close" width={20} height={20} />
                                </span>
                            </button>
                            <span className={styles.uploadingLabel}>
                                {/* The original is up; the server is
                                    converting a photo this browser could
                                    not open. */}
                                {msg.processing
                                    ? "Processing…"
                                    : <>Uploading {Math.round(msg.uploadProgress ?? 0)}%</>}
                            </span>
                        </div>
                    )}

                    {/* Failed overlay — tap ring to retry, X to remove */}
                    {isFailed && (
                        <div className={styles.overlay}>
                            <button
                                type="button"
                                className={styles.retryBtn}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    onRetry?.()
                                }}
                                aria-label="Retry upload"
                            >
                                <Icon icon="mdi:refresh" width={16} height={16} />
                                Retry
                            </button>
                            <button
                                type="button"
                                className={styles.removeBtn}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    onRemove?.()
                                }}
                                aria-label="Remove photo"
                            >
                                <Icon icon="mdi:close" width={16} height={16} />
                            </button>
                            <span className={styles.failedLabel}>
                                Upload failed
                            </span>
                        </div>
                    )}
                </div>

                {caption && (
                    <span
                        className={`${styles.caption} ${
                            isMine ? styles.captionMine : ""
                        }`}
                    >
                        {caption}
                    </span>
                )}

                {showTime && (
                    <span className={styles.time}>
                        {timeLabel}
                        {isMine && !isFailed && (
                            <Icon
                                icon={
                                    isUploading
                                        ? "mdi:clock-outline"
                                        : "mdi:check-all"
                                }
                                width={11}
                                height={11}
                                className={
                                    seen && !isUploading ? styles.seenIcon : ""
                                }
                            />
                        )}
                    </span>
                )}
            </div>

            <OverlayPresence>
                {viewerOpen && (
                    // One item: the full image, with the 640px thumb the bubble
                    // already has cached so the viewer opens on something and
                    // swaps to the full file once it has loaded. The dialog's own
                    // label is what a screen reader announces — in a bubble the
                    // photo IS the message and there is nothing else to say.
                    <MediaLightbox
                        media={[{
                            id: msg.id,
                            media_type: "image",
                            file_url: fullSrc,
                            thumbnail_url: bubbleSrc,
                        }]}
                        label="Photo viewer"
                        onClose={() => setViewerOpen(false)}
                    />
                )}
            </OverlayPresence>

            <OverlayPresence>
                {confirmCancel && (
                    <CancelConfirm
                        onKeep={() => setConfirmCancel(false)}
                        onConfirm={() => {
                            setConfirmCancel(false)
                            onRemove?.()
                        }}
                    />
                )}
            </OverlayPresence>
        </div>
    )
}
