/**
 * The CV's cards below the hero: Sport details, Career, Achievements, and the
 * card frame Highlights sits in. Server components — nothing here has state.
 *
 * Every card is the same frame (CVSection): a small icon + uppercase heading,
 * then the content. No tables anywhere: a table on a 360px screen is a
 * sideways scroll, and on paper it is a form nobody asked for.
 */

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"

import { VerificationLine as AchievementVerification } from "@/features/achievements/components/AchievementCard/AchievementCard"
import {
  ACHIEVEMENT_LEVEL_LABELS,
  ACHIEVEMENT_TYPE_ICONS,
} from "@/features/achievements/achievementMeta"
import type { Achievement } from "@/features/achievements/types"
import { formatAchievedDate } from "@/features/achievements/utils/achievementDates"
import { VerificationLine as CareerVerification } from "@/features/career/components/CareerEntryCard/CareerEntryCard"
import {
  CAREER_ENTRY_TYPE_LABELS,
  CAREER_SQUAD_LEVEL_LABELS,
  organizationInitials,
} from "@/features/career/careerMeta"
import type { CareerEntry } from "@/features/career/types"
import { careerDuration, formatCareerRange } from "@/features/career/utils/careerDates"
import type { PublicPosition } from "@/features/profile/services/publicProfile.api"
import type { CVPrimarySport, CVSeason } from "../../services/cv.api"
import styles from "./PublicCVView.module.css"
import CVImage from "./CVImage"

// ── The card frame ────────────────────────────────────────────

export function CVSection({
  title,
  icon,
  children,
}: {
  title: string
  icon: string
  children: ReactNode
}) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>
        <Icon icon={icon} width={16} height={16} aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  )
}

// ── Sport details ─────────────────────────────────────────────

export function CVSportDetails({
  primarySport,
  positions,
}: {
  primarySport: CVPrimarySport
  positions: PublicPosition[]
}) {
  const attributes = primarySport.attributes ?? []

  return (
    <CVSection title="Sport details" icon="mdi:tune-variant">
      <p className={styles.sportName}>{primarySport.sport}</p>

      {positions.length > 0 && (
        <ul className={styles.chipRow} aria-label="Positions">
          {positions.map((position) => (
            <li
              key={`${position.sport}-${position.name}`}
              className={
                position.is_primary
                  ? `${styles.chip} ${styles.chipStrong}`
                  : styles.chip
              }
            >
              {position.name}
            </li>
          ))}
        </ul>
      )}

      {/* Sport-agnostic by construction — "Preferred foot" for a footballer,
          "Batting style" for a cricketer, with no code here knowing either
          exists. Absent entirely when show_attributes is off. */}
      {attributes.length > 0 && (
        <dl className={styles.attrGrid}>
          {attributes.map((attribute) =>
            attribute.value ? (
              <div key={attribute.name} className={styles.attr}>
                <dt className={styles.attrLabel}>{attribute.name}</dt>
                <dd className={styles.attrValue}>{attribute.value}</dd>
              </div>
            ) : null
          )}
        </dl>
      )}
    </CVSection>
  )
}

// ── This season ───────────────────────────────────────────────

const counted = (count: number, one: string, many: string) =>
  count > 0 ? `${count} ${count === 1 ? one : many}` : null

/** The season's totals from the match diary. Behind the same switch as the profile's. */
export function CVSeasonBlock({ season }: { season: CVSeason }) {
  const figures = [
    { value: season.matches, label: season.matches === 1 ? "Match" : "Matches" },
    { value: season.goals, label: season.goals === 1 ? "Goal" : "Goals" },
    { value: season.assists, label: season.assists === 1 ? "Assist" : "Assists" },
  ]
  const highlights = [
    counted(season.hat_tricks, "hat-trick", "hat-tricks"),
    counted(season.clean_sheets, "clean sheet", "clean sheets"),
    season.player_of_match_count > 0
      ? `${season.player_of_match_count}× player of the match`
      : null,
  ].filter((line): line is string => line !== null)

  return (
    <CVSection title={`This season · ${season.season}`} icon="mdi:soccer">
      <dl className={styles.attrGrid}>
        {figures.map((figure) => (
          <div key={figure.label} className={styles.attr}>
            <dt className={styles.attrLabel}>{figure.label}</dt>
            <dd className={styles.attrValue}>{figure.value}</dd>
          </div>
        ))}
        <div className={styles.attr}>
          <dt className={styles.attrLabel}>Won · Drawn · Lost</dt>
          <dd className={styles.attrValue}>
            {season.wins} · {season.draws} · {season.losses}
          </dd>
        </div>
      </dl>
      {highlights.length > 0 && (
        <ul className={`${styles.chipRow} ${styles.seasonChips}`} aria-label="Season highlights">
          {highlights.map((line) => (
            <li key={line} className={styles.chip}>
              {line}
            </li>
          ))}
        </ul>
      )}
    </CVSection>
  )
}

// ── Career ────────────────────────────────────────────────────

/**
 * A vertical timeline: the club's logo is the node on the rail, the stint
 * beside it. The verified tick is CareerEntryCard's own badge.
 */
export function CVCareerTimeline({ entries }: { entries: CareerEntry[] }) {
  return (
    <CVSection title="Career" icon="mdi:briefcase-outline">
      <ol className={styles.timeline}>
        {entries.map((entry) => {
          const duration = careerDuration(entry)
          const squadLine = [
            entry.squad_level
              ? CAREER_SQUAD_LEVEL_LABELS[entry.squad_level]
              : null,
            entry.age_group || null,
            CAREER_ENTRY_TYPE_LABELS[entry.entry_type],
          ]
            .filter(Boolean)
            .join(" · ")
          const logo = entry.organization?.logo

          return (
            <li key={entry.id} className={styles.timelineItem}>
              <span className={styles.timelineLogo} aria-hidden="true">
                {/* A logo that fails to load shows the initials, as a missing one does. */}
                <CVImage
                  src={logo}
                  loading="lazy"
                  fallback={organizationInitials(entry.organization_name)}
                />
              </span>

              <div className={styles.timelineBody}>
                <p className={styles.rowPeriod}>
                  {formatCareerRange(entry)}
                  {duration && (
                    <span className={styles.rowMuted}> · {duration}</span>
                  )}
                </p>
                <p className={styles.rowTitle}>{entry.title}</p>
                <p className={styles.rowOrg}>{entry.organization_name}</p>
                {squadLine && <p className={styles.rowMeta}>{squadLine}</p>}
                <CareerVerification entry={entry} />
              </div>
            </li>
          )
        })}
      </ol>
    </CVSection>
  )
}

// ── Achievements ──────────────────────────────────────────────

/** A medal per award: the type's icon in a round badge, the award beside it. */
export function CVAchievements({
  achievements,
}: {
  achievements: Achievement[]
}) {
  return (
    <CVSection title="Achievements" icon="mdi:trophy-variant-outline">
      <ol className={styles.medals}>
        {achievements.map((achievement) => {
          const meta = [
            achievement.event_name || null,
            achievement.level
              ? ACHIEVEMENT_LEVEL_LABELS[achievement.level]
              : null,
          ]
            .filter(Boolean)
            .join(" · ")

          return (
            <li key={achievement.id} className={styles.medal}>
              <span className={styles.medalBadge} aria-hidden="true">
                <Icon
                  icon={
                    ACHIEVEMENT_TYPE_ICONS[achievement.achievement_type] ??
                    "mdi:medal-outline"
                  }
                  width={22}
                  height={22}
                />
              </span>

              <div className={styles.medalBody}>
                <p className={styles.rowTitle}>{achievement.title}</p>
                {meta && <p className={styles.rowOrg}>{meta}</p>}
                <p className={styles.rowPeriod}>
                  {formatAchievedDate(achievement.achieved_date)}
                </p>
                <AchievementVerification achievement={achievement} />
              </div>
            </li>
          )
        })}
      </ol>
    </CVSection>
  )
}
