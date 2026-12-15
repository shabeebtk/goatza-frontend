"use client"

import Link from "next/link"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { useRecruitmentDiscover } from "@/features/recruitments/hooks/useRecruitments"
import { isAcceptingApplications } from "@/features/recruitments/accepting"
import { formatSessionDate } from "@/features/recruitments/sessionDisplay"
import { FALLBACK_TRIAL_TIME_ZONE } from "@/features/recruitments/trialEnded"
import type { Recruitment } from "@/features/recruitments/services/recruitments.api"
import styles from "./OpenTrialsCard.module.css"

const MAX_ITEMS = 3

/**
 * The top of the discover "Recommended" rail, on Home, so a player sees trials
 * they can apply to without going looking. Players only (the page decides).
 *
 * Reuses `useRecruitmentDiscover` — the same query key as the Recruitments
 * tab, so opening one after the other costs nothing, and its 10-minute
 * staleTime matches the server's cache.
 *
 * Eligible only (`is_eligible !== false`, as the Best match rule reads it) and
 * still taking applications: a card on Home that leads to "Applications
 * closed" or "not your age group" is noise. Nothing while loading, nothing on
 * an error, nothing when the list is empty — Home is the feed, and a card
 * that says "no trials" there is only in the way.
 */
export function pickOpenTrials(recommended: Recruitment[] | undefined): Recruitment[] {
  return (recommended ?? [])
    .filter((r) => r.match?.is_eligible !== false && isAcceptingApplications(r))
    .slice(0, MAX_ITEMS)
}

export default function OpenTrialsCard() {
  const { data } = useRecruitmentDiscover()
  const items = pickOpenTrials(data?.recommended)

  if (items.length === 0) return null

  return (
    <section className={styles.card} aria-labelledby="home-open-trials">
      <header className={styles.head}>
        <h2 id="home-open-trials" className={styles.title}>
          <Icon icon="mdi:whistle-outline" width={18} height={18} aria-hidden="true" />
          Open trials for you
        </h2>
        <Link href="/recruitments" className={styles.seeAll}>
          See all
        </Link>
      </header>

      <ul className={styles.list}>
        {items.map((r) => {
          const place = r.venue_name || r.city
          const date = r.event_date
            ? formatSessionDate(r.event_date, r.timezone || FALLBACK_TRIAL_TIME_ZONE)
            : ""
          return (
            <li key={r.id}>
              <Link href={`/recruitments/${r.id}`} className={styles.row}>
                <Avatar
                  src={r.organization.logo || undefined}
                  alt=""
                  initials={r.organization.name.slice(0, 2).toUpperCase()}
                  size="sm"
                />
                <span className={styles.text}>
                  <span className={styles.rowTitle}>{r.title}</span>
                  <span className={styles.meta}>
                    {[r.organization.name, date, place].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Icon
                  icon="mdi:chevron-right"
                  width={18}
                  height={18}
                  className={styles.chevron}
                  aria-hidden="true"
                />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
