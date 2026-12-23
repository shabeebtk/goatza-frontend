"use client"

import Link from "next/link"
import clsx from "clsx"
import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { useNavigation } from "@/shared/services/navigation.service"
import { useImageFailed } from "@/shared/hooks/useImageFailed"
import styles from "./OrgCard.module.css"

/** Minimal, feature-agnostic data contract (see UserCardData). */
export interface OrgCardData {
  username: string
  name: string
  headline?: string
  logo?: string
  /** Draws the Goatza Pro badge on the logo. */
  is_pro?: boolean
}

interface OrgCardProps {
  org: OrgCardData
  /** Optional action rendered beneath the body — e.g. a follow button. */
  action?: React.ReactNode
  /** Optional line under the headline — e.g. "city · 3.2 km" in the listing. */
  meta?: React.ReactNode
  /** Merged onto the root so consumers (e.g. the vertical grid) can resize it. */
  className?: string
}

export default function OrgCard({ org, action, meta, className }: OrgCardProps) {
  const { toProfile } = useNavigation()
  // A logo that fails to load shows the initials tile, as a missing one does.
  const logo = useImageFailed(org.logo)

  return (
    <div className={clsx(styles.card, className)}>
      <Link href={toProfile(org.username, "organization")} className={styles.body}>
        <span className={styles.logoFrame}>
          <span className={styles.logoWrap}>
            {org.logo && !logo.failed ? (
              <img src={org.logo} alt={`${org.name} logo`} className={styles.logo} {...logo.imgProps} />
            ) : (
              <span className={styles.logoFallback}>
                {org.name?.slice(0, 2).toUpperCase()}
              </span>
            )}
          </span>
          {org.is_pro && <ProBadge size="md" className={styles.proBadge} />}
        </span>

        <span className={styles.nameRow}>
          <span className={styles.name}>{org.name}</span>
        </span>

        {org.headline && <p className={styles.headline}>{org.headline}</p>}

        {meta && <span className={styles.meta}>{meta}</span>}
      </Link>

      {action && <div className={styles.action}>{action}</div>}
    </div>
  )
}
