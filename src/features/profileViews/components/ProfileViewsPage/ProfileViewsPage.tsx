"use client"

import { useCallback } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import dayjs from "dayjs"
import { Icon } from "@iconify/react"

import DailyViewsChart from "../DailyViewsChart/DailyViewsChart"
import { useEntitlements } from "@/features/plans/hooks/usePlans"
import { openUpgradeForKey } from "@/features/plans/store/upgradeSheet.store"
import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"
import ProfileShareMenu from "@/features/profile/components/ProfileShareMenu/ProfileShareMenu"
import { useMyProfile } from "@/features/profile/hooks/useProfileQueries"
import { SettingsRows, SettingsToggleRow } from "@/features/settings/components/SettingsMenu/SettingsMenu"
import { BackHeader } from "@/shared/components/ui"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import Button from "@/shared/components/ui/Button/Button"
import { useNavigation } from "@/shared/services/navigation.service"
import { useAuthStore } from "@/store/auth.store"

import {
  useProfileViewSettings,
  useProfileViewsList,
  useSetPrivateBrowsing,
} from "../../hooks/useProfileViews"
import {
  DEFAULT_PROFILE_VIEW_WINDOW,
  PROFILE_VIEWERS_FEATURE,
  PROFILE_VIEW_WINDOWS,
  type ProfileViewItem,
  type ProfileViewWindow,
  type ProfileViewsFirstPage,
} from "../../types"
import { privateBrowsingDescription } from "../../copy"
import styles from "./ProfileViewsPage.module.css"

/** ?days=7|30|90, else 90. */
export function parseWindow(raw: string | null | undefined): ProfileViewWindow {
  const days = Number(raw)
  return (PROFILE_VIEW_WINDOWS as number[]).includes(days)
    ? (days as ProfileViewWindow)
    : DEFAULT_PROFILE_VIEW_WINDOW
}

/** "now", "5m ago", "3h ago", "2d ago", then the day. */
export function shortAgo(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const minutes = Math.max(0, Math.floor((now - then) / 60_000))
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return dayjs(iso).format("D MMM")
}

const KIND_TILES: { key: keyof ProfileViewsFirstPage["by_kind"]; label: string }[] = [
  { key: "clubs", label: "Clubs" },
  { key: "coaches", label: "Coaches" },
  { key: "scouts", label: "Scouts" },
  { key: "players", label: "Players" },
]

/**
 * /profile-views: who viewed your profile.
 *
 * The numbers (total, unique viewers, by kind, the trend, top places) are the
 * Free part and always show. The list of WHO is Pro: locked, it is three
 * blurred placeholder rows (no real data) under a "Go Pro" card. A private
 * viewer, a minor, or anyone viewing a minor's profile comes back anonymised
 * ("A coach from Kerala") and is never a link.
 *
 * Acting as an org: a calm sentence and no requests, because every one of
 * these endpoints is the person's own.
 */
export default function ProfileViewsPage() {
  const actorType = useAuthStore((s) => s.actorType)
  const isPerson = actorType === "user"

  if (!isPerson) {
    return (
      <div className={styles.page}>
        <BackHeader title="Profile views" fallback="/home" />
        <div className={styles.calm}>
          <Icon icon="mdi:account-switch-outline" width={28} height={28} aria-hidden="true" />
          <p>Profile views are for your personal profile. Switch to your account to see them.</p>
        </div>
      </div>
    )
  }

  return <PersonProfileViews />
}

function PersonProfileViews() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const days = parseWindow(searchParams?.get("days"))

  const list = useProfileViewsList(days)
  const { data: entitlements } = useEntitlements()
  const userId = useAuthStore((s) => s.user?.id ?? "")

  const pickWindow = (next: ProfileViewWindow) => {
    if (next === days) return
    router.replace(`${pathname || "/profile-views"}?days=${next}`, { scroll: false })
  }

  const first = list.data?.pages[0] as ProfileViewsFirstPage | undefined
  const rows = (list.data?.pages ?? []).flatMap((page) => page.results)

  const loadMore = useCallback(
    () => list.fetchNextPage({ cancelRefetch: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list.fetchNextPage]
  )
  const sentinelRef = useLoadMoreSentinel({
    hasNextPage: !!list.hasNextPage,
    isFetchingNextPage: list.isFetchingNextPage,
    isError: list.isFetchNextPageError,
    fetchNextPage: loadMore,
  })

  const openUpgrade = () =>
    openUpgradeForKey(PROFILE_VIEWERS_FEATURE, entitlements, {
      name: "Who viewed your profile",
      message: "See who viewed your profile with Pro.",
      account: { type: "person", id: userId },
    })

  return (
    <div className={styles.page}>
      <BackHeader title="Profile views" fallback="/home" />

      <div className={styles.chips} role="group" aria-label="Time range">
        {PROFILE_VIEW_WINDOWS.map((window) => (
          <button
            key={window}
            type="button"
            className={`${styles.chip} ${window === days ? styles.chipOn : ""}`}
            aria-pressed={window === days}
            onClick={() => pickWindow(window)}
          >
            {window} days
          </button>
        ))}
      </div>

      {list.isLoading ? (
        <PageSkeleton />
      ) : list.isError && !list.data ? (
        <div className={styles.calm} role="alert">
          <p>Couldn&apos;t load your profile views.</p>
          <Button variant="outline" size="sm" onClick={() => list.refetch()} loading={list.isRefetching}>
            Try again
          </Button>
        </div>
      ) : first ? (
        <>
          <Summary first={first} />

          {first.locked ? (
            <LockedTeaser onUpgrade={openUpgrade} />
          ) : first.total === 0 ? (
            <EmptyWindow days={days} />
          ) : (
            <section aria-labelledby="profile-viewers-title" className={styles.listSection}>
              <h2 id="profile-viewers-title" className={styles.sectionTitle}>
                Who viewed
              </h2>
              <ul className={styles.list}>
                {rows.map((item) => (
                  <ViewerRow key={item.id} item={item} />
                ))}
              </ul>
              {list.hasNextPage && (
                <div className={styles.more}>
                  <div ref={sentinelRef} aria-hidden="true" />
                  {list.isFetchNextPageError ? (
                    <p className={styles.moreError}>Couldn&apos;t load more.</p>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={loadMore}
                    loading={list.isFetchingNextPage}
                  >
                    {list.isFetchNextPageError ? "Try again" : "Load more"}
                  </Button>
                </div>
              )}
            </section>
          )}
        </>
      ) : null}

      <BrowsePrivatelyRow />
    </div>
  )
}

// ── Pieces ────────────────────────────────────────────────────

function Summary({ first }: { first: ProfileViewsFirstPage }) {
  const tiles = KIND_TILES.map((tile) => ({ ...tile, count: first.by_kind[tile.key] }))
  if (first.by_kind.others > 0) {
    tiles.push({ key: "others", label: "Others", count: first.by_kind.others })
  }

  return (
    <section className={styles.summary} aria-label="Your numbers">
      <div className={styles.totals}>
        <p className={styles.total}>
          <span className={styles.totalNumber}>{first.total.toLocaleString()}</span>
          <span className={styles.totalLabel}>{first.total === 1 ? "view" : "views"}</span>
        </p>
        <p className={styles.unique}>
          {first.unique_viewers.toLocaleString()}{" "}
          {first.unique_viewers === 1 ? "person or club" : "people and clubs"}
        </p>
      </div>

      <ul className={styles.tiles}>
        {tiles.map((tile) => (
          <li key={tile.key} className={styles.tile}>
            <span className={styles.tileCount}>{tile.count.toLocaleString()}</span>
            <span className={styles.tileLabel}>{tile.label}</span>
          </li>
        ))}
      </ul>

      {first.trend.length > 0 && <DailyViewsChart points={first.trend} />}

      {first.top_places.length > 0 && (
        <div className={styles.places}>
          <h2 className={styles.sectionTitle}>Top places</h2>
          <ol className={styles.placeList}>
            {first.top_places.slice(0, 3).map((place) => (
              <li key={place.place} className={styles.placeRow}>
                <Icon icon="mdi:map-marker-outline" width={16} height={16} aria-hidden="true" />
                <span className={styles.placeName}>{place.place}</span>
                <span className={styles.placeCount}>{place.count.toLocaleString()}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}

function ViewerRow({ item }: { item: ProfileViewItem }) {
  const { toProfile } = useNavigation()
  const when = shortAgo(item.last_viewed_at)
  const meta = [when, item.views > 1 ? `${item.views} views` : null].filter(Boolean).join(" · ")

  if (item.is_private || !item.username) {
    return (
      <li className={styles.row} data-private="true">
        <span className={styles.silhouette} aria-hidden="true">
          <Icon icon="mdi:account-outline" width={22} height={22} />
        </span>
        <span className={styles.rowText}>
          <span className={styles.rowName}>
            {item.label}
            <span className={styles.privateTag}>Private</span>
          </span>
          <span className={styles.rowMeta}>{meta}</span>
        </span>
      </li>
    )
  }

  const detail = [item.subtitle, item.place].filter(Boolean).join(" · ")
  const href = toProfile(item.username, item.target_type === "organization" ? "organization" : "user")

  return (
    <li className={styles.rowItem}>
      <Link href={href} className={styles.row}>
        <Avatar
          src={item.avatar ?? undefined}
          initials={(item.name ?? item.username).slice(0, 2).toUpperCase()}
          size="md"
        />
        <span className={styles.rowText}>
          <span className={styles.rowName}>{item.name ?? item.username}</span>
          {detail && <span className={styles.rowDetail}>{detail}</span>}
          <span className={styles.rowMeta}>{meta}</span>
        </span>
        <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.rowChevron} aria-hidden="true" />
      </Link>
    </li>
  )
}

function LockedTeaser({ onUpgrade }: { onUpgrade: () => void }) {
  return (
    <section className={styles.teaser} aria-labelledby="profile-viewers-locked">
      <ul className={styles.ghostRows} aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <li key={index} className={styles.ghostRow}>
            <span className={styles.ghostAvatar} />
            <span className={styles.ghostLines}>
              <span className={styles.ghostLine} />
              <span className={`${styles.ghostLine} ${styles.ghostLineShort}`} />
            </span>
          </li>
        ))}
      </ul>
      <div className={styles.teaserCard}>
        <h2 id="profile-viewers-locked" className={styles.teaserTitle}>
          See who viewed your profile
        </h2>
        <p className={styles.teaserText}>Clubs, coaches and scouts who looked you up, with Pro.</p>
        <Button variant="brand" size="md" onClick={onUpgrade}>
          Go Pro
        </Button>
      </div>
    </section>
  )
}

function EmptyWindow({ days }: { days: ProfileViewWindow }) {
  const { data: profile } = useMyProfile()
  return (
    <div className={styles.empty}>
      <p>No views in the last {days} days. Share your profile to get seen.</p>
      {profile?.username && (
        <ProfileShareMenu
          target={{ type: "user", id: profile.id }}
          username={profile.username}
          name={profile.name}
          avatarUrl={profile.profile_photo}
          subtitle={profile.headline || profile.primary_sport?.sport}
          isOwnProfile
          targetId={profile.id}
        />
      )}
    </div>
  )
}

/** The same switch as Settings → Privacy. */
export function BrowsePrivatelyRow() {
  const role = useAuthStore((state) => state.user?.role)
  const { data } = useProfileViewSettings()
  const setPrivate = useSetPrivateBrowsing()

  return (
    <SettingsRows>
      <SettingsToggleRow
        icon="mdi:incognito"
        label="Browse privately"
        description={privateBrowsingDescription(role)}
        checked={data?.private_browsing ?? false}
        busy={setPrivate.isPending}
        onChange={(next) => setPrivate.mutate(next)}
      />
    </SettingsRows>
  )
}

function PageSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true" data-testid="profile-views-skeleton">
      <span className={`${styles.skeletonBlock} ${styles.skeletonTotal}`} />
      <span className={styles.skeletonTiles}>
        {[0, 1, 2, 3].map((index) => (
          <span key={index} className={styles.skeletonBlock} />
        ))}
      </span>
      <span className={`${styles.skeletonBlock} ${styles.skeletonChart}`} />
    </div>
  )
}
