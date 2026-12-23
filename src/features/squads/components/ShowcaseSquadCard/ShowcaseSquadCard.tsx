"use client"

import Link from "next/link"
import { Icon } from "@iconify/react"

import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import { useImageFailed } from "@/shared/hooks/useImageFailed"
import { countLabel, initialsOf, publicSquadPath, showcaseMeta } from "../../squadUtils"
import type { ShowcasePreviewMember, ShowcaseSquadCard as Card } from "../../types"
import styles from "./ShowcaseSquadCard.module.css"

const FACES = 5

/** A round photo, or initials when there is none (a minor, on the anonymous route). */
export function ShowcaseAvatar({
  name,
  photo,
  size,
  className,
}: {
  name: string
  photo: string
  size: number
  className?: string
}) {
  // A photo that fails to load shows the initials, as a missing one does.
  const image = useImageFailed(photo)
  return (
    <span
      className={`${styles.avatar} ${className ?? ""}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden="true"
    >
      {photo && !image.failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className={styles.avatarImg} loading="lazy" decoding="async" {...image.imgProps} />
      ) : (
        initialsOf(name)
      )}
    </span>
  )
}

function FacePile({ members }: { members: ShowcasePreviewMember[] }) {
  if (members.length === 0) return null
  return (
    <span className={styles.faces} aria-hidden="true">
      {members.slice(0, FACES).map((member, index) => (
        <ShowcaseAvatar
          key={`${member.name}-${index}`}
          name={member.name}
          photo={member.photo}
          size={28}
          className={styles.face}
        />
      ))}
    </span>
  )
}

/**
 * One squad on a club's profile and on its squads page, linking to the squad's
 * page. With a photo: the 16:9 band with the name over a scrim. Without one: the
 * compact row (a pitch-artwork tile with the sport icon, the name and the
 * count), which reads better than a large empty placeholder.
 */
export default function ShowcaseSquadCard({
  orgUsername,
  squad,
}: {
  orgUsername: string
  squad: Card
}) {
  const href = publicSquadPath(orgUsername, squad.id)
  const meta = showcaseMeta(squad)
  const players = countLabel(squad.members_count, "player", "players")
  // A photo that fails to load gives the compact row, exactly as a squad with
  // no photo gets.
  const photo = useImageFailed(squad.photo_url)

  if (!squad.photo_url || photo.failed) {
    return (
      <Link href={href} className={styles.row}>
        <span className={styles.rowTile} aria-hidden="true">
          {/* A tile, not a cover: the slot is a 64px square in the row. A span,
              inside a link. */}
          <DefaultArt variant="tile" seed={squad.id} as="span" className={styles.rowTileArt}>
            <Icon icon={squad.sport.icon_name || "mdi:shield-account-outline"} width={30} height={30} />
          </DefaultArt>
        </span>
        <span className={styles.rowText}>
          <span className={styles.rowName}>{squad.name}</span>
          <span className={styles.rowMeta}>
            {[squad.sport.name, squad.level_label].filter(Boolean).join(" · ")}
            {" · "}
            {players}
          </span>
          {squad.head_coach_name && (
            <span className={styles.rowCoach}>Coach {squad.head_coach_name}</span>
          )}
        </span>
        <FacePile members={squad.preview_members} />
        <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
      </Link>
    )
  }

  return (
    <Link href={href} className={styles.card}>
      <span className={styles.photo}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={squad.photo_url} alt="" className={styles.photoImg} loading="lazy" decoding="async" {...photo.imgProps} />
        <span className={styles.scrim} aria-hidden="true" />
        <span className={styles.overlay}>
          <span className={styles.name}>{squad.name}</span>
          {meta && <span className={styles.meta}>{meta}</span>}
        </span>
      </span>
      <span className={styles.foot}>
        <FacePile members={squad.preview_members} />
        <span className={styles.count}>{players}</span>
        {squad.head_coach_name && (
          <span className={styles.coach}>Coach {squad.head_coach_name}</span>
        )}
      </span>
    </Link>
  )
}
