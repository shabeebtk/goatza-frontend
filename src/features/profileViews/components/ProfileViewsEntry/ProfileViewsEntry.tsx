"use client"

import Link from "next/link"
import { Icon } from "@iconify/react"

import { useProfileViewSummary } from "../../hooks/useProfileViews"
import styles from "./ProfileViewsEntry.module.css"

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`

/**
 * The slim row under your own profile's buttons: how many profile views in
 * the last 90 days, and how many of them were clubs. Free and Pro alike: the
 * numbers are the free part. It always leads to /profile-views.
 *
 * Loading is a one-line skeleton; an error renders nothing at all, because
 * nothing on the profile depends on it.
 */
export default function ProfileViewsEntry() {
  const { data, isLoading, isError } = useProfileViewSummary()

  if (isLoading) {
    return <div className={styles.skeleton} aria-hidden="true" data-testid="profile-views-entry-skeleton" />
  }
  if (isError || !data) return null

  const views = data.last_90_days
  const clubs = data.clubs_90_days

  return (
    <Link href="/profile-views" className={styles.entry}>
      <span className={styles.icon} aria-hidden="true">
        <Icon icon="mdi:eye-outline" width={18} height={18} />
      </span>
      <span className={styles.text}>
        {views > 0 ? (
          <>
            <span className={styles.count}>{plural(views, "profile view", "profile views")}</span>
            <span className={styles.window}> · last 90 days</span>
          </>
        ) : (
          <span className={styles.count}>No profile views yet</span>
        )}
      </span>
      {clubs > 0 && <span className={styles.chip}>{plural(clubs, "club", "clubs")}</span>}
      <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
    </Link>
  )
}
