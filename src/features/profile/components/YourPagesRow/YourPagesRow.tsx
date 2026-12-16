"use client"

import Link from "next/link"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { useOrganizations } from "@/features/organization/hooks/useOrganizations"
import { profilePath } from "@/shared/services/profileUrl"
import styles from "./YourPagesRow.module.css"

/**
 * "Your pages" on a club manager's OWN profile: each page they run, or the way
 * to make the first one.
 *
 * Their personal profile is mostly a player's form, and what they are here for
 * is the club, so this is what stands where the player prompts were. The links
 * open the page itself; acting as the club is the switcher's job.
 *
 * The same list Home's card reads, so it costs no request. Nothing until it is
 * known, so "Create" never flashes at somebody who has a page.
 */
export default function YourPagesRow() {
  const { data: organizations } = useOrganizations()

  if (!organizations) return null

  return (
    <nav className={styles.row} aria-label="Your pages">
      <span className={styles.label}>Your pages</span>
      <span className={styles.links}>
        {organizations.map((organization) => (
          <Link
            key={organization.id}
            href={profilePath(organization.username, "organization")}
            className={styles.chip}
          >
            <Avatar
              src={organization.logo || undefined}
              alt=""
              initials={organization.name.slice(0, 2).toUpperCase()}
              size="xs"
            />
            <span className={styles.name}>{organization.name}</span>
          </Link>
        ))}
        {organizations.length === 0 && (
          <Link href="/organization/create" className={styles.chip}>
            <Icon icon="mdi:plus" width={16} height={16} aria-hidden="true" />
            <span className={styles.name}>Create your club page</span>
          </Link>
        )}
      </span>
    </nav>
  )
}
