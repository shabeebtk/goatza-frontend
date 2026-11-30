"use client"

/**
 * /settings/boosts (a person) and /organization/admin/[id]/boosts (a club, any
 * member): the account's boosts, Active / Past. The tab is `?status=past` and
 * a tab REPLACES the route. Each row: what was boosted, its status (icon +
 * word), days left or the end date, and "{reach} people · {taps} taps",
 * linking to its results. Grows as its end comes into view.
 */

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Icon } from "@iconify/react"

import { formatDay } from "@/features/plans/billing"
import type { BillingAccount } from "@/features/plans/types"
import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import { BackHeader } from "@/shared/components/ui"

import {
  EMPTY_BOOSTS_LINE,
  TYPE_WORDS,
  boostResultsHref,
  daysLeftLabel,
  reachLine,
} from "../../boosts"
import { useBoostsList } from "../../hooks/useBoosts"
import type { Boost, BoostsListStatus } from "../../types"
import BoostStatusPill from "../BoostStatusPill/BoostStatusPill"
import styles from "./BoostsPage.module.css"

function whenLine(boost: Boost): string {
  if (boost.status === "active") return daysLeftLabel(boost.days_left)
  const day = formatDay(boost.ended_at ?? boost.ends_at)
  return day ? `Ended ${day}` : ""
}

function BoostRow({ boost, account }: { boost: Boost; account: BillingAccount }) {
  return (
    <li>
      <Link href={boostResultsHref(account, boost.id)} className={styles.row}>
        <Avatar
          src={boost.target.image || undefined}
          initials={(boost.target.name || boost.title).slice(0, 2).toUpperCase()}
          size="md"
        />
        <span className={styles.rowBody}>
          <span className={styles.rowTop}>
            <span className={styles.rowName}>{boost.target.name || boost.title}</span>
            <BoostStatusPill status={boost.status} />
          </span>
          <span className={styles.rowMeta}>
            {TYPE_WORDS[boost.target_type]} · {whenLine(boost)}
          </span>
          <span className={styles.rowStats}>{reachLine(boost.stats)}</span>
        </span>
        <Icon icon="mdi:chevron-right" width={20} height={20} aria-hidden="true" />
      </Link>
    </li>
  )
}

export default function BoostsPage({ account }: { account: BillingAccount }) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const status: BoostsListStatus = searchParams.get("status") === "past" ? "past" : "active"

  const {
    data,
    isLoading,
    isError,
    refetch,
    isRefetching,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useBoostsList(account, status)

  const sentinelRef = useLoadMoreSentinel({
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    isError: isFetchNextPageError,
    fetchNextPage: () => fetchNextPage({ cancelRefetch: false }),
  })

  const rows = data?.pages.flatMap((page) => page.results) ?? []

  const setStatus = (next: BoostsListStatus) => {
    const params = new URLSearchParams(searchParams.toString())
    if (next === "past") params.set("status", "past")
    else params.delete("status")
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const back =
    account.kind === "organization"
      ? `/organization/admin/${account.orgId}/dashboard`
      : "/settings"

  return (
    <div className={styles.page}>
      <BackHeader title="Boosts" fallback={back} />

      <div className={styles.body}>
        <div className={styles.tabs} role="tablist" aria-label="Boosts">
          {(["active", "past"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={status === tab}
              className={`${styles.tab} ${status === tab ? styles.tabOn : ""}`}
              onClick={() => setStatus(tab)}
            >
              {tab === "active" ? "Active" : "Past"}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className={styles.skeleton} aria-hidden="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <span key={i} className={styles.bone} />
            ))}
          </div>
        ) : isError && !data ? (
          <div className={styles.state} role="alert">
            <p>Couldn&apos;t load your boosts.</p>
            <button
              type="button"
              className={styles.retry}
              onClick={() => refetch()}
              disabled={isRefetching}
            >
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className={styles.state}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Icon icon="mdi:rocket-launch-outline" width={28} height={28} />
            </span>
            <p>{status === "active" ? EMPTY_BOOSTS_LINE : "No past boosts yet."}</p>
          </div>
        ) : (
          <ul className={styles.list}>
            {rows.map((boost) => (
              <BoostRow key={boost.id} boost={boost} account={account} />
            ))}
          </ul>
        )}

        <div ref={sentinelRef} aria-hidden="true" />
        {hasNextPage && (
          <button
            type="button"
            className={styles.loadMore}
            onClick={() => fetchNextPage({ cancelRefetch: false })}
            disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        )}
      </div>
    </div>
  )
}
