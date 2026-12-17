"use client"

/**
 * CardLoader — the preview box of a generated share image, from "being made"
 * to "here it is". Used by the profile share card (ShareCardSheet) and the
 * training session card (TrainingShareSheet).
 *
 * A card takes a second or three to render at the origin, and a dark box with a
 * faint gradient read as broken. So while it is made the box is already the
 * card's exact shape (post 4:5, story 9:16) on a light surface, with a faint
 * sketch of a card in it (avatar, title bars, stat blocks), a soft sweep across
 * it and a caption that moves on every 1.2 s ("Making your card…" →
 * "Adding your stats…" → "Almost ready…"; see cardLoaderCaption.ts). The image
 * fades in (200 ms) once it has really painted, and a failure is the same
 * "Couldn't make the image." + Try again the training sheet always had.
 *
 * Two ways an image arrives, one component:
 *   - `src` is a ready object URL (training: fetched with the bearer token) →
 *     it paints almost at once, and `failed` says the fetch failed.
 *   - `src` is the route's own URL (profile card: a plain `<img src>`) → the
 *     `<img>` loading IS the render; an `<img>` that fails to load is a failure
 *     too, and Try again loads it once more.
 *
 * Reduced motion: no sweep and no caption fade; the caption still changes,
 * because it says something.
 */

import { useEffect, useState } from "react"
import { Icon } from "@iconify/react"

import Button from "../Button/Button"
import {
  CARD_LOADER_CAPTION_MS,
  cardLoaderCaptionAt,
  hasNextCaption,
} from "./cardLoaderCaption"
import styles from "./CardLoader.module.css"

export type CardLoaderFormat = "post" | "story"

export type CardLoaderProps = {
  /** The card's shape: post 4:5, story 9:16. */
  format: CardLoaderFormat
  /** The image to show; null while it is still being made. */
  src: string | null
  alt: string
  /** The image could not be made (a fetch that failed before there was a src). */
  failed?: boolean
  /**
   * `src` is the last image, kept on screen dimmed while the next one is made.
   * The caption shows over it; the sketch does not.
   */
  stale?: boolean
  /** After Try again has reset the box. Leave out when reloading the `<img>` is all it takes. */
  onRetry?: () => void
  /** The `<img>` painted this src (what "ready" means for a route URL). */
  onLoad?: (src: string) => void
  /** The `<img>` could not load this src. */
  onError?: (src: string) => void
  /**
   * Changes whenever a new image starts being made, so the captions start
   * again from "Making your card…". Defaults to the src.
   */
  roundKey?: string
  /** Sizing (height / max-height / margins) is the host's; the shape is ours. */
  className?: string
}

export default function CardLoader({
  format,
  src,
  alt,
  failed = false,
  stale = false,
  onRetry,
  onLoad,
  onError,
  roundKey,
  className,
}: CardLoaderProps) {
  // Keyed by src AND attempt, so a Try again on the same URL is a new <img>
  // (a fresh request) rather than the one that already failed.
  const [attempt, setAttempt] = useState(0)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [erroredKey, setErroredKey] = useState<string | null>(null)

  const imgKey = src ? `${src}#${attempt}` : null
  const loaded = imgKey !== null && loadedKey === imgKey
  const showError = failed || (imgKey !== null && erroredKey === imgKey)
  const making = !showError && (!loaded || stale)

  const retry = () => {
    setErroredKey(null)
    setAttempt((n) => n + 1)
    onRetry?.()
  }

  return (
    <div
      className={className ? `${styles.frame} ${className}` : styles.frame}
      data-format={format}
      aria-busy={making}
    >
      {showError ? (
        <div className={styles.error} role="alert">
          <Icon icon="mdi:image-broken-variant" width={32} height={32} aria-hidden="true" />
          <p>Couldn&apos;t make the image.</p>
          <Button size="sm" variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          {src && imgKey && (
            // A generated PNG (an object URL or our own route) at a fixed size;
            // next/image would add a second transform in front of it.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={imgKey}
              src={src}
              alt={alt}
              className={styles.image}
              data-loaded={loaded ? "" : undefined}
              data-stale={stale ? "" : undefined}
              onLoad={() => {
                setLoadedKey(imgKey)
                onLoad?.(src)
              }}
              onError={() => {
                setErroredKey(imgKey)
                onError?.(src)
              }}
            />
          )}
          {making && (
            <LoaderOverlay
              key={`${roundKey ?? src ?? "pending"}#${attempt}`}
              sketch={!loaded}
            />
          )}
        </>
      )}
    </div>
  )
}

/**
 * The sketch and the caption. Mounted fresh for every new image (its key), so
 * the captions start from the first each time without an effect resetting
 * state.
 */
function LoaderOverlay({ sketch }: { sketch: boolean }) {
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (!hasNextCaption(step)) return
    const timer = setTimeout(() => setStep((n) => n + 1), CARD_LOADER_CAPTION_MS)
    return () => clearTimeout(timer)
  }, [step])

  const caption = cardLoaderCaptionAt(step)

  return (
    <div className={styles.overlay} data-sketch={sketch ? "" : undefined}>
      {sketch && (
        <div className={styles.sketch} aria-hidden="true">
          <span className={styles.avatar} />
          <span className={`${styles.bar} ${styles.barTitle}`} />
          <span className={`${styles.bar} ${styles.barSub}`} />
          <span className={styles.stats}>
            <span className={styles.stat} />
            <span className={styles.stat} />
            <span className={styles.stat} />
          </span>
          <span className={`${styles.bar} ${styles.barFoot}`} />
        </div>
      )}
      <p className={styles.caption} role="status" aria-live="polite">
        {/* Keyed so each new caption fades in rather than swapping hard. */}
        <span key={caption} className={styles.captionText}>
          {caption}
        </span>
      </p>
    </div>
  )
}
