"use client"

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"
import clsx from "clsx"

import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import { useImageFailed } from "@/shared/hooks/useImageFailed"
import type { SportBrief } from "../../types"
import styles from "./SquadPhoto.module.css"

const FALLBACK_ICON = "mdi:shield-account-outline"

/**
 * A squad's photo band, or the placeholder when it has none: the pitch artwork
 * (DefaultArt, seeded by the squad) with the sport's own icon in white, and a
 * quiet "Add a squad photo" only for someone who can add one (squads.manage).
 * The list card and the squad page's banner both use it, so the two never
 * disagree about what a squad without a photo looks like.
 *
 * The band's height is the caller's (`className`); `children` is laid over it —
 * the sport chip on a card, the stats on the page.
 */
export default function SquadPhoto({
  photoUrl,
  sport,
  showAddHint,
  seed,
  className,
  children,
}: {
  photoUrl: string
  sport: SportBrief
  showAddHint: boolean
  /** The squad's id: varies the artwork between squads. */
  seed?: string
  className?: string
  children?: ReactNode
}) {
  // A photo that fails to load shows the placeholder, as a missing one does.
  const photo = useImageFailed(photoUrl)
  return (
    <div className={clsx(styles.band, className)}>
      {photoUrl && !photo.failed ? (
        // A plain img: the URL is R2's, already sized at upload, and the band
        // crops it with object-fit rather than asking next/image for a variant.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" className={styles.photo} loading="lazy" decoding="async" {...photo.imgProps} />
      ) : (
        // The art layer hides itself from screen readers; the hint, when it is
        // there, is read.
        <DefaultArt variant="cover" seed={seed} className={styles.placeholder}>
          <Icon
            icon={sport.icon_name || FALLBACK_ICON}
            width={40}
            height={40}
            className={styles.placeholderIcon}
            aria-hidden="true"
          />
          {showAddHint && <span className={styles.addHint}>Add a squad photo</span>}
        </DefaultArt>
      )}
      {children}
    </div>
  )
}

/** The sport's name in a dark chip at the band's top left. */
export function SportChip({ sport }: { sport: SportBrief }) {
  return <span className={styles.sportChip}>{sport.name}</span>
}
