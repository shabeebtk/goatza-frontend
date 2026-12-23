/**
 * The CV's hero — the part a coach reads in the two seconds before deciding
 * whether to scroll: cover, photo, name, what they play, how old, where from,
 * and the measurables as chips.
 *
 * Server-rendered like the rest of the sheet; the action row arrives as
 * `children` (a client island) so this file stays free of state.
 *
 * Only fields the CV already carried are drawn. The cover is the profile's
 * own, from the same payload (for a minor the server empties it, and the hero
 * falls back to the pitch artwork). There is no "years playing" on a CV payload,
 * so there is no chip for it.
 */

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"

import type { PublicPosition } from "@/features/profile/services/publicProfile.api"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import CVImage from "./CVImage"
import { getRoleLabel } from "@/shared/constants/roles"
import {
  experienceLevelLabel,
  heightLabel,
  weightLabel,
} from "../../cvMeta"
import type { CVProfile } from "../../services/cv.api"
import styles from "./PublicCVView.module.css"

export default function CVHero({
  profile,
  displayName,
  positions,
  phone,
  children,
}: {
  profile: CVProfile
  displayName: string
  /** Already narrowed to the CV's sport. */
  positions: PublicPosition[]
  /** Present only when the owner switched "Show phone number" on. */
  phone: string | null
  children?: ReactNode
}) {
  const primarySport = profile.primary_sport

  const mainPosition =
    positions.find((p) => p.is_primary)?.name ??
    primarySport?.primary_position ??
    positions[0]?.name ??
    null

  // "Striker · Football" — the line under the name that says what they do.
  const playLine = [mainPosition, primarySport?.sport]
    .filter(Boolean)
    .join(" · ")

  const location = profile.location
    ? [profile.location.city, profile.location.country_code]
        .filter(Boolean)
        .join(", ")
    : null

  // Key facts. Each one is skipped when the player never gave it: an empty
  // chip reads as an unfinished profile.
  const facts = [
    { label: "Height", value: heightLabel(profile.height_cm) },
    { label: "Weight", value: weightLabel(profile.weight_kg) },
    {
      label: "Level",
      value: primarySport?.experience_level
        ? experienceLevelLabel(primarySport.experience_level)
        : null,
    },
  ].filter((fact): fact is { label: string; value: string } => !!fact.value)

  return (
    <header className={styles.hero}>
      <div className={styles.cover}>
        {/* A cover that fails to load gets the pitch artwork, as a missing one
            does. The art is screen only: print and the Minimal design keep the
            plain band (see .coverArt in the stylesheet). */}
        <CVImage
          src={profile.cover_photo}
          className={styles.coverImg}
          fallback={
            <DefaultArt variant="cover" seed={profile.id} className={styles.coverArt} />
          }
        />
      </div>

      <div className={styles.heroBody}>
        {/* Size is Avatar's own (`xl` = 92px) — overriding it here would be a
            specificity coin-toss between two CSS modules. The ring is a
            wrapper so it can lift the photo over the cover's edge. */}
        <span className={styles.photoRing}>
          <Avatar
            src={profile.profile_photo || undefined}
            initials={displayName.slice(0, 2).toUpperCase()}
            alt={displayName}
            size="xl"
          />
        </span>

        <h1 className={styles.name}>{displayName}</h1>
        <p className={styles.handle}>@{profile.username}</p>

        {playLine && <p className={styles.playLine}>{playLine}</p>}

        <ul className={styles.metaRow}>
          <li className={styles.roleBadge}>{getRoleLabel(profile.role)}</li>
          {profile.age_group && (
            <li className={styles.metaItem}>
              <Icon icon="mdi:account-clock-outline" width={15} height={15} aria-hidden="true" />
              {profile.age_group}
            </li>
          )}
          {location && (
            <li className={styles.metaItem}>
              <Icon icon="mdi:map-marker-outline" width={15} height={15} aria-hidden="true" />
              {location}
            </li>
          )}
        </ul>

        {profile.headline && (
          <p className={styles.headline}>{profile.headline}</p>
        )}

        {facts.length > 0 && (
          <dl className={styles.keyFacts}>
            {facts.map((fact) => (
              <div key={fact.label} className={styles.keyFact}>
                <dt className={styles.keyFactLabel}>{fact.label}</dt>
                <dd className={styles.keyFactValue}>{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {/* On screen the number lives behind the Contact button; on paper
            there is no button, so it prints as text. */}
        {phone && (
          <p className={styles.printPhone}>
            Phone: <span>{phone}</span>
          </p>
        )}

        {children}
      </div>
    </header>
  )
}
