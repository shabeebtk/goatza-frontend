"use client"

/**
 * The CV's highlights: poster thumbnails in a grid, each opening the app's
 * media player (MediaLightbox) on that clip, with a swipe to the others.
 *
 * MediaLightbox rather than HighlightViewer: the CV is read logged out, and the
 * highlight viewer counts views and offers the owner's menu through
 * authenticated calls. The lightbox is the media-only player chat and
 * recruitments use — the same chrome, sound store, back-to-close and scroll
 * lock, and nothing that needs an account.
 *
 * The thumbnails are server-rendered <img>s inside buttons, so the grid is
 * there before any JavaScript, and on paper each clip prints as a still.
 */

import { useState } from "react"
import { Icon } from "@iconify/react"

import MediaLightbox, {
  type MediaLightboxItem,
} from "@/shared/components/ImageLightbox/MediaLightbox"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { clipDurationLabel } from "../../cvMeta"
import type { CVHighlight } from "../../services/cv.api"
import styles from "./PublicCVView.module.css"

export default function CVHighlightsGrid({
  clips,
  name,
}: {
  clips: CVHighlight[]
  name: string
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  const media: MediaLightboxItem[] = clips.map((clip) => ({
    id: clip.id,
    media_type: "video" as const,
    file_url: clip.file_url,
    thumbnail_url: clip.thumbnail_url || null,
    duration: clip.duration,
  }))

  return (
    <>
      <ul className={styles.clips}>
        {clips.map((clip, index) => {
          const label = clip.title || `Highlight ${index + 1}`
          const duration = clipDurationLabel(clip.duration)

          return (
            <li key={clip.id} className={styles.clip}>
              <button
                type="button"
                className={styles.clipButton}
                onClick={() => setOpenIndex(index)}
                aria-label={`Play ${label} by ${name}`}
              >
                {clip.thumbnail_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={clip.thumbnail_url}
                    alt=""
                    className={styles.clipThumb}
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <span className={styles.clipThumbEmpty} aria-hidden="true" />
                )}
                <span className={styles.clipPlay} aria-hidden="true">
                  <Icon icon="mdi:play" width={22} height={22} />
                </span>
                {duration && (
                  <span className={styles.clipDuration} aria-hidden="true">
                    {duration}
                  </span>
                )}
              </button>
              {clip.title && <p className={styles.clipTitle}>{clip.title}</p>}
            </li>
          )
        })}
      </ul>

      <OverlayPresence>
        {openIndex !== null && (
          <MediaLightbox
            media={media}
            startIndex={openIndex}
            onClose={() => setOpenIndex(null)}
            label={`${name}'s highlights`}
          />
        )}
      </OverlayPresence>
    </>
  )
}
