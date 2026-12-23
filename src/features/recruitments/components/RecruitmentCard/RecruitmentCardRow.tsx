"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import type { useImageFailed } from "@/shared/hooks/useImageFailed"
import type { Recruitment } from "../../services/recruitments.api"
import { PILL_CLASS, type Pill } from "./cardPill"
import styles from "./RecruitmentCardRow.module.css"

/**
 * The trial day for the row's calendar tile, in pieces. Built by
 * RecruitmentCard from the SAME day its written date comes from.
 */
export type DateTile =
  | { kind: "trial"; weekday: string; day: string; month: string }
  | { kind: "deadline"; day: string; month: string }

/**
 * THE COMPACT ROW: RecruitmentCard's second layout, for the lists players
 * scan (All recruitments, Recommended, Saved, an org's trials). About 120px
 * tall instead of the poster's ~450, so a phone shows about five trials a
 * screen.
 *
 * MARKUP ONLY. Every value arrives worked out: the variant, the pill, the
 * venue line, the date, the positions, the count, the action, the cover's
 * load state. RecruitmentCard computes them once for both layouts, so the two
 * can never disagree about a trial.
 *
 *   [ 76x95 cover / date tile ] [ pill · badge          ] [ save  ]
 *                               [ Title, two lines max  ] [ share ]
 *                               [ (o) Org name          ]
 *                               [ Venue · 6 km · date ]
 *                               [ U17 · Free       ][  Apply  ]
 *
 * One link and up to three controls, never nested: the TITLE is the <a> and
 * stretches over the whole row with ::after (the thumb included); the org
 * link, save, share and the action sit above it as controls of their own.
 */
export default function RecruitmentCardRow({
  recruitment,
  titleId,
  href,
  orgHref,
  isOwner,
  isDraft,
  isMuted,
  trialOver,
  isSaved,
  canShare,
  pill,
  badge,
  isBestMatch,
  venueValue,
  venueTitle,
  otherCentres,
  date,
  dateTile,
  ageFeeValue,
  countLabel,
  sortedPositions,
  matched,
  cover,
  actionLabel,
  onToggleSave,
  onShare,
  children,
}: {
  recruitment: Recruitment
  titleId: string
  href: string
  /** Null when the org is not shown (the card is on the org's own page). */
  orgHref: string | null
  isOwner: boolean
  isDraft: boolean
  isMuted: boolean
  trialOver: boolean
  isSaved: boolean
  canShare: boolean
  pill: Pill | null
  badge: string | null
  isBestMatch: boolean
  venueValue: string
  venueTitle: string
  otherCentres: number
  /** "Sat 9 Jan" or "Apply by 9 Jan": the written date. */
  date: string | null
  dateTile: DateTile | null
  ageFeeValue: string
  countLabel: string | null
  sortedPositions: string[]
  matched: Set<string>
  /** Null with no cover, or a cover that failed (the date tile then shows). */
  cover: {
    src: string
    eager: boolean
    imgProps: ReturnType<typeof useImageFailed>["imgProps"]
  } | null
  actionLabel: string
  onToggleSave: () => void
  onShare: () => void
  /** The share sheet, rendered beside the row. */
  children?: ReactNode
}) {
  // With no cover the tile carries the date, so the facts line does not say
  // it twice. It is still WRITTEN for a screen reader (the tile is hidden).
  const dateInTile = !cover && dateTile !== null

  return (
    <div className={styles.wrap}>
      <article
        className={[
          styles.row,
          isMuted ? styles.muted : "",
          isDraft ? styles.draft : "",
          trialOver ? styles.ended : "",
        ].filter(Boolean).join(" ")}
        aria-labelledby={titleId}
      >
        <div className={styles.thumb} aria-hidden="true">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- media-domain URL, no loader
            <img
              src={cover.src}
              alt=""
              className={styles.thumbImg}
              loading={cover.eager ? "eager" : "lazy"}
              decoding="async"
              {...cover.imgProps}
            />
          ) : (
            <DefaultArt variant="tile" seed={recruitment.id} className={styles.tile}>
              <DateTileFace
                tile={dateTile}
                sportIcon={recruitment.sport.icon_name || "mdi:trophy-outline"}
              />
            </DefaultArt>
          )}
        </div>

        <div className={styles.body}>
          {/* DOM order is title-then-pill, as on the poster, so it READS that
              way; CSS lifts the pill line above the title. */}
          <Link href={href} className={styles.titleLink}>
            <h3 id={titleId} className={styles.title}>
              {recruitment.title}
            </h3>
          </Link>

          {(pill || isBestMatch || badge) && (
            <div className={styles.status}>
              {pill && (
                <span className={`${styles.pill} ${styles[PILL_CLASS[pill.tone]]}`}>
                  {pill.dot && <span className={styles.dot} aria-hidden="true" />}
                  {pill.label}
                </span>
              )}
              {isBestMatch && <span className={styles.bestMatch}>Best match</span>}
              {badge && <span className={styles.badge}>{badge}</span>}
            </div>
          )}

          {orgHref && (
            <Link href={orgHref} className={styles.orgLink}>
              <Avatar
                src={recruitment.organization.logo}
                initials={recruitment.organization.name?.slice(0, 2).toUpperCase()}
                size="xs"
                className={styles.orgAvatar}
              />
              <span className={styles.orgName}>{recruitment.organization.name}</span>
            </Link>
          )}

          {(venueValue || date || otherCentres > 0) && (
            <p className={styles.facts}>
              {venueValue && (
                <span className={styles.venue} title={venueTitle}>
                  {venueValue}
                </span>
              )}
              {date &&
                (dateInTile ? (
                  <span className={styles.srOnly}>{date}</span>
                ) : (
                  <span className={styles.date}>{date}</span>
                ))}
              {otherCentres > 0 && (
                <span className={styles.more}>
                  +{otherCentres} more {otherCentres === 1 ? "centre" : "centres"}
                </span>
              )}
            </p>
          )}

          {/* The owner reads its applicants here, where a player reads the ages
              and the fee; both when there is room. Positions join the line
              only on a wide row (a container query), so they are always in
              the hidden list for a screen reader. That list is INSIDE this
              line so the line stays the body's last child: the last two
              children clear the action pill (see the stylesheet). */}
          {(ageFeeValue || countLabel || sortedPositions.length > 0) && (
            <p className={styles.meta}>
              {isOwner && countLabel && (
                <span className={styles.metaStrong}>{countLabel}</span>
              )}
              {ageFeeValue && <span>{ageFeeValue}</span>}
              {!isOwner && countLabel && <span>{countLabel}</span>}
              {sortedPositions.length > 0 && (
                <span className={styles.positions} aria-hidden="true">
                  {sortedPositions.map((name, i) => (
                    <span
                      key={`${name}-${i}`}
                      className={matched.has(name) ? styles.hit : undefined}
                    >
                      {i > 0 ? ", " : ""}
                      {name}
                    </span>
                  ))}
                </span>
              )}
              {sortedPositions.length > 0 && (
                <span className={styles.srOnly}>{sortedPositions.join(", ")}</span>
              )}
            </p>
          )}
        </div>

        <div className={styles.side}>
          {(!isOwner || canShare) && (
            <div className={styles.icons}>
              {/* Bookmark — viewer only; saving your own posting is meaningless.
                  Outside the stretched link, or it would swallow the tap. */}
              {!isOwner && (
                <button
                  type="button"
                  className={`${styles.iconBtn} ${isSaved ? styles.iconBtnOn : ""}`}
                  onClick={onToggleSave}
                  aria-pressed={isSaved}
                  aria-label={isSaved ? "Remove from saved" : "Save recruitment"}
                  title={isSaved ? "Saved" : "Save"}
                >
                  <Icon
                    icon={isSaved ? "mdi:bookmark" : "mdi:bookmark-outline"}
                    className={styles.iconGlyph}
                  />
                </button>
              )}
              {canShare && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={onShare}
                  aria-label="Share recruitment"
                  title="Share"
                >
                  <Icon icon="mdi:share-variant-outline" className={styles.iconGlyph} />
                </button>
              )}
            </div>
          )}

          <Link href={href} className={styles.action} aria-describedby={titleId}>
            {actionLabel}
          </Link>
        </div>
      </article>

      {children}
    </div>
  )
}

/**
 * What the tile says on the artwork: the trial's weekday, day and month; with
 * only a deadline, "Apply by" over the day and month; with neither, the sport.
 * Decorative (the thumb is aria-hidden): the date is written in the text.
 */
function DateTileFace({ tile, sportIcon }: { tile: DateTile | null; sportIcon: string }) {
  if (!tile) {
    return <Icon icon={sportIcon} className={styles.tileIcon} />
  }
  return (
    <>
      <span className={styles.tileSmall}>
        {tile.kind === "trial" ? tile.weekday : "Apply by"}
      </span>
      <span className={styles.tileDay}>{tile.day}</span>
      <span className={styles.tileMonth}>{tile.month}</span>
    </>
  )
}
