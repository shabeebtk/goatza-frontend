"use client"

import type { ReactNode } from "react"
import { useSearchParams } from "next/navigation"
import { Icon } from "@iconify/react"

import { isPlanError } from "@/features/plans/planErrors"
import { BackHeader } from "@/shared/components/ui"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import Button from "@/shared/components/ui/Button/Button"
import { useAuthStore } from "@/store/auth.store"

import { useCompare, useScoutingOverview } from "../../hooks/useScouting"
import { useScoutUpgrade } from "../../hooks/useScoutUpgrade"
import { initialsOf, stageLabel, workspaceHref } from "../../scouting"
import { COMPARE_MAX, type CompareItem, type CompareMatchSummary } from "../../types"
import StarRating from "../StarRating/StarRating"
import styles from "./ComparePage.module.css"

export const DASH = "—"

/** ?ids=a,b,c → 2 or 3 distinct ids, else whatever was given (the page says so). */
export function readIds(raw: string | null | undefined): string[] {
  const ids: string[] = []
  for (const part of (raw ?? "").split(",")) {
    const id = part.trim()
    if (id && !ids.includes(id)) ids.push(id)
  }
  return ids
}

function perMatchLine(summary: CompareMatchSummary): string {
  if (!summary.total_matches) return DASH
  const parts = summary.stats.slice(0, 3).map((stat) => {
    const value = Number(stat.total) / summary.total_matches
    return `${stat.short_label || stat.name} ${value.toFixed(2)}`
  })
  return parts.length ? parts.join(" · ") : DASH
}

type Row = { label: string; cell: (item: CompareItem) => ReactNode }

/**
 * Two or three watchlist players side by side, players as columns. On a phone
 * the table scrolls sideways with the row labels pinned. Every missing value is
 * a dash: a field the profile withholds (a minor's height, weight and
 * attributes) is null, like one that was never filled in.
 */
export default function ComparePage() {
  const searchParams = useSearchParams()
  const ids = readIds(searchParams?.get("ids"))
  const valid = ids.length >= 2 && ids.length <= COMPARE_MAX

  const compare = useCompare(valid ? ids : [])
  const overview = useScoutingOverview()
  const openUpgrade = useScoutUpgrade()
  const stages = overview.data?.stages
  const back = workspaceHref(useAuthStore((s) => s.user?.role))

  const rows: Row[] = [
    { label: "Age group", cell: (item) => item.entry.player.age_group || DASH },
    {
      label: "Position",
      cell: (item) => item.entry.player.primary_position || item.entry.player.primary_sport || DASH,
    },
    { label: "City", cell: (item) => item.entry.player.city || DASH },
    {
      label: "Rating",
      cell: (item) => (item.entry.rating ? <StarRating value={item.entry.rating} size="sm" /> : DASH),
    },
    { label: "Stage", cell: (item) => stageLabel(item.entry.stage, stages) },
    { label: "Tags", cell: (item) => (item.entry.tags.length ? item.entry.tags.join(", ") : DASH) },
    { label: "Height", cell: (item) => (item.height_cm != null ? `${item.height_cm} cm` : DASH) },
    { label: "Weight", cell: (item) => (item.weight_kg != null ? `${item.weight_kg} kg` : DASH) },
    {
      label: "Attributes",
      cell: (item) =>
        item.attributes?.length
          ? item.attributes.map((attribute) => `${attribute.name}: ${attribute.value}`).join(" · ")
          : DASH,
    },
    { label: "Highlights", cell: (item) => String(item.highlights_count) },
    { label: "Verified career", cell: (item) => String(item.verified_career_count) },
    {
      label: "Matches",
      cell: (item) => (item.match_summary ? String(item.match_summary.total_matches) : DASH),
    },
    {
      label: "Per match",
      cell: (item) => (item.match_summary ? perMatchLine(item.match_summary) : DASH),
    },
  ]

  const items = compare.data ?? []

  return (
    <div className={styles.page}>
      <div className={styles.top} data-print-hide="">
        <BackHeader title="Compare" fallback={back} />
        {items.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            leftIcon={<Icon icon="mdi:printer-outline" width={16} height={16} />}
          >
            Print
          </Button>
        )}
      </div>

      {!valid ? (
        <div className={styles.calm} role="status">
          <p>Pick 2 or 3 players from a list to compare them.</p>
          <Button href={back} variant="outline" size="sm">
            Back to your lists
          </Button>
        </div>
      ) : compare.isLoading ? (
        <div className={styles.skeleton} aria-busy="true" aria-label="Loading the comparison" />
      ) : compare.isError ? (
        <div className={styles.calm} role="alert">
          {isPlanError(compare.error) ? (
            <>
              <p>Comparing players is part of Pro.</p>
              <Button variant="brand" size="sm" onClick={openUpgrade}>
                See Pro
              </Button>
            </>
          ) : (
            <>
              <p>Couldn&apos;t load this comparison.</p>
              <Button variant="outline" size="sm" onClick={() => compare.refetch()}>
                Try again
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className={styles.scroller} data-print-root="">
          <table className={styles.table}>
            <caption className={styles.caption}>Comparing {items.length} players</caption>
            <thead>
              <tr>
                <th scope="col" className={styles.corner}>
                  <span className={styles.srOnly}>Player</span>
                </th>
                {items.map((item) => (
                  <th key={item.entry.id} scope="col" className={styles.playerHead}>
                    <Avatar
                      src={item.entry.player.profile_photo || undefined}
                      alt=""
                      initials={initialsOf(item.entry.player.name)}
                      size="md"
                      pro={item.entry.player.is_pro}
                    />
                    <span className={styles.playerName}>{item.entry.player.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row" className={styles.rowLabel}>
                    {row.label}
                  </th>
                  {items.map((item) => (
                    <td key={item.entry.id} className={styles.cell}>
                      {row.cell(item)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
