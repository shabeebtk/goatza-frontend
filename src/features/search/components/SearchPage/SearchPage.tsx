"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Icon } from "@iconify/react"
import PlayersRail from "@/features/explore/components/PlayersRail/PlayersRail"
import OrgsRail from "@/features/explore/components/OrgsRail/OrgsRail"
import { useAuthStore } from "@/store/auth.store"
import SearchInput from "../SearchInput/SearchInput"
import RecentSearches from "../RecentSearches/RecentSearches"
import SearchPostsList from "../SearchPostsList/SearchPostsList"
import SearchPlayersRail from "./SearchPlayersRail"
import SearchOrgsRail from "./SearchOrgsRail"
import { useRecentSearches } from "../../hooks/useRecentSearches"
import { useNavigation } from "@/shared/services/navigation.service"
import {
  useSearchPlayers,
  useSearchOrgs,
  useSearchPosts,
  MIN_QUERY_LENGTH,
} from "../../hooks/useSearchQueries"
import styles from "./SearchPage.module.css"

const TEAMS_TYPES = "club,team"
const ACADEMY_TYPES = "academy"
const DEBOUNCE_MS = 350

/** Open trials are a player's list: a club has no trial to apply to, and
 *  /recruitments from the org dashboard would leave it. */
const OPEN_TRIALS_HREF = "/recruitments"

/**
 * /search — one query fans out to Players / Teams & Clubs / Academies rails and
 * a vertical Posts feed (LinkedIn-style sectioned results).
 *
 * Idle (nothing typed, or under the 2-character threshold) it is a start
 * screen rather than a blank page: recent searches when there are any (or one
 * line saying what can be searched), Quick picks into the explore lists and
 * open trials, then the same "near you" players rail and Academies rail the
 * Explore page shows. Those rails are mounted ONLY while idle, so a search
 * never runs their queries underneath its own.
 *
 * The URL `?q=` is the single source of truth for the *committed* (debounced)
 * query — it drives every section hook and is restored on back-navigation from
 * an explore listing. The controlled input is re-seeded from the URL during
 * render (the "adjust state on prop change" pattern) so we never setState in an
 * effect. One debounce owns all four hooks, so a keystroke never storms them.
 */
export default function SearchPage() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const spString = searchParams.toString()
  const { toExploreList } = useNavigation()
  const isOrgAdminView = useAuthStore((s) => s.isOrgAdminView)

  // URL is the source of truth for the committed query.
  const committedQ = searchParams.get("q") ?? ""

  const commitQ = useCallback(
    (value: string) => {
      const params = new URLSearchParams(spString)
      if (value.trim()) params.set("q", value)
      else params.delete("q")
      const qs = params.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [router, pathname, spString]
  )

  // ── Controlled input ─────────────────────────────────────────
  const [input, setInput] = useState(committedQ)

  // Re-seed the box when the URL query changes from outside (back-nav, a recent
  // tap). Done during render, not in an effect. While typing, the debounce only
  // commits after a pause, so `committedQ` catches up to a value the box already
  // holds → this branch is a no-op then.
  const [seenCommitted, setSeenCommitted] = useState(committedQ)
  if (committedQ !== seenCommitted) {
    setSeenCommitted(committedQ)
    setInput(committedQ)
  }

  // Debounced commit → URL. Clearing the timer on each keystroke means only the
  // last pause fires, so the four hooks refetch once per settled query.
  useEffect(() => {
    const t = setTimeout(() => {
      if (input !== committedQ) commitQ(input)
    }, DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [input, committedQ, commitQ])

  // ── Recent searches ──────────────────────────────────────────
  const { recents, save, remove, clear } = useRecentSearches()

  // Enter — commit immediately (bypass the debounce) and save to recents.
  const submit = useCallback(() => {
    commitQ(input)
    const trimmed = input.trim()
    if (trimmed.length >= MIN_QUERY_LENGTH) save(trimmed)
  }, [commitQ, input, save])

  const clearInput = useCallback(() => {
    setInput("")
    commitQ("")
  }, [commitQ])

  // Tap a recent → fill the box, run now, and bump it to the top.
  const runRecent = useCallback(
    (term: string) => {
      setInput(term)
      commitQ(term)
      save(term)
    },
    [commitQ, save]
  )

  // ── Section data (committed query drives everything) ─────────
  const q = committedQ.trim()
  const active = q.length >= MIN_QUERY_LENGTH

  const players = useSearchPlayers(q)
  const teams = useSearchOrgs(q, TEAMS_TYPES)
  const academies = useSearchOrgs(q, ACADEMY_TYPES)
  const posts = useSearchPosts(q)

  const sections = [players, teams, academies, posts]
  const anyFetching = active && sections.some((s) => s.isFetching)

  // Page-level empty: only once every section has settled without error and
  // returned nothing. An errored section shows its own retry instead — one
  // failing section never blanks the others.
  const anyLoading = sections.some((s) => s.isLoading)
  const playersCount = players.data?.results.length ?? 0
  const teamsCount = teams.data?.results.length ?? 0
  const academiesCount = academies.data?.results.length ?? 0
  const postsCount =
    posts.data?.pages.reduce((n, p) => n + p.results.length, 0) ?? 0
  const allEmpty =
    active &&
    !anyLoading &&
    !players.isError &&
    !teams.isError &&
    !academies.isError &&
    !posts.isError &&
    playersCount + teamsCount + academiesCount + postsCount === 0

  return (
    <div className={styles.page}>
      <header className={styles.head} data-page-sticky-header="">
        <button
          type="button"
          className={styles.back}
          onClick={() => router.back()}
          aria-label="Go back"
        >
          <Icon icon="mdi:arrow-left" width={22} height={22} />
        </button>

        <div className={styles.inputSlot}>
          <SearchInput
            value={input}
            onChange={setInput}
            onSubmit={submit}
            onClear={clearInput}
            isFetching={anyFetching}
          />
        </div>
      </header>

      {!active ? (
        <div className={styles.start}>
          {recents.length > 0 ? (
            <RecentSearches
              recents={recents}
              onPick={runRecent}
              onRemove={remove}
              onClear={clear}
            />
          ) : (
            <p className={styles.startHint}>
              Search players, clubs, academies and posts
            </p>
          )}

          <nav className={styles.quickPicks} aria-labelledby="search-quick-picks">
            <h2 id="search-quick-picks" className={styles.startHeading}>
              Quick picks
            </h2>
            <ul className={styles.chips}>
              <li>
                <Link href={toExploreList("players")} className={styles.chip}>
                  <Icon icon="mdi:run" width={18} height={18} aria-hidden="true" />
                  Players
                </Link>
              </li>
              <li>
                <Link href={toExploreList("academies")} className={styles.chip}>
                  <Icon icon="mdi:school-outline" width={18} height={18} aria-hidden="true" />
                  Academies
                </Link>
              </li>
              <li>
                <Link href={toExploreList("organizations")} className={styles.chip}>
                  <Icon icon="mdi:shield-outline" width={18} height={18} aria-hidden="true" />
                  Clubs &amp; teams
                </Link>
              </li>
              {!isOrgAdminView && (
                <li>
                  <Link href={OPEN_TRIALS_HREF} className={styles.chip}>
                    <Icon icon="mdi:whistle-outline" width={18} height={18} aria-hidden="true" />
                    Open trials
                  </Link>
                </li>
              )}
            </ul>
          </nav>

          {/* Exactly as ExplorePage mounts them: the nearby rail hides itself
              with no location on the profile. */}
          <div className={styles.startRails}>
            <PlayersRail mode="nearby" />
            <OrgsRail
              types={ACADEMY_TYPES}
              nearbyTitle="Academies"
              popularTitle="academies"
              seeAllHref={toExploreList("academies")}
            />
          </div>
        </div>
      ) : allEmpty ? (
        <div className={styles.emptyState} role="status">
          <Icon
            icon="mdi:magnify-close"
            width={52}
            height={52}
            className={styles.emptyIcon}
            aria-hidden="true"
          />
          <p className={styles.emptyTitle}>No results for “{q}”</p>
          <p className={styles.emptyBody}>
            Try checking your spelling or searching with fewer words.
          </p>
        </div>
      ) : (
        // Any tap inside the results (a card, a see-all, a post) counts as
        // engagement → save the query to recents.
        <div
          className={styles.sections}
          onClickCapture={() => save(q)}
          aria-busy={anyFetching ? true : undefined}
        >
          <SearchPlayersRail q={q} seeAllHref={toExploreList("players", q)} />
          <SearchOrgsRail
            q={q}
            types={TEAMS_TYPES}
            title="Teams & Clubs"
            seeAllHref={toExploreList("organizations", q)}
          />
          <SearchOrgsRail
            q={q}
            types={ACADEMY_TYPES}
            title="Academies"
            seeAllHref={toExploreList("academies", q)}
          />
          <SearchPostsList q={q} />
        </div>
      )}
    </div>
  )
}
