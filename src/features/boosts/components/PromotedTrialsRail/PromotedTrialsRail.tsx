"use client"

/**
 * Recruitments' Promoted mini-rail: up to two boosted trials the player suits,
 * above "Recommended for you", each card labelled Promoted. Renders nothing
 * when the server sent none. Never inside the ranked sections: they are
 * exactly what they would be without boosts.
 */

import { Icon } from "@iconify/react"

import type { PromotedItem } from "../../types"
import PromotedCard from "../PromotedCard/PromotedCard"
import styles from "./PromotedTrialsRail.module.css"

export const DISCOVER_PROMOTED_LIMIT = 2

export default function PromotedTrialsRail({ items }: { items: PromotedItem[] | undefined }) {
  const shown = (items ?? []).filter((item) => item.type === "trial").slice(0, DISCOVER_PROMOTED_LIMIT)
  if (shown.length === 0) return null

  return (
    <section className={styles.rail} aria-label="Promoted trials">
      <header className={styles.heading}>
        <span className={styles.headingIcon} aria-hidden="true">
          <Icon icon="mdi:bullhorn-outline" width={16} height={16} />
        </span>
        <div className={styles.headingText}>
          <h2 className={styles.title}>Promoted trials</h2>
          <p className={styles.subtitle}>Clubs paid to show you these</p>
        </div>
      </header>
      <div className={styles.track}>
        {shown.map((promo) => (
          <div key={promo.boost_id} className={styles.slide}>
            <PromotedCard promo={promo} surface="discover" />
          </div>
        ))}
      </div>
    </section>
  )
}
