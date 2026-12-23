"use client"

/**
 * MatchDiaryPage — the player's own diary, at /matches.
 *
 * Self-scoped like the API: it always shows the SIGNED-IN player's matches, so
 * there is no username in the URL and no visibility check that could be
 * forgotten. A coach, a scout or an organization actor gets the server's own
 * 403 message rather than an empty list, because "you have no matches" and
 * "this feature is not for your account" are very different things to read.
 *
 * The order of the page:
 *
 *   1. What wants an answer: matches still on this phone (PendingMatchesBar) and,
 *      once, "Show your season on your profile?".
 *   2. The season overview for the current filters. A compact card with a "See
 *      all stats" toggle, and from 1024px the full card in a sticky right rail.
 *   3. Fixtures. First the ones missing their result, then Up next.
 *   4. Results, PLAYED matches only, grouped by month. Fixtures live in Up next,
 *      so the list has no status filter and never shows one twice.
 *
 * Filters drive SERVER params. The list is paginated, so filtering the loaded
 * pages would hide matches that had simply not been fetched yet.
 *
 * ── Reading a match, then editing it ──────────────────────────
 *
 * Tapping a card OPENS THE DETAIL MODAL, not the edit form. "Edit match" opens
 * the sheet over the modal and leaves it mounted underneath, so one back press
 * or a save lands on the match that was being read, with the edit already
 * showing. See useMatchDetailState.
 *
 * A "Best" in the advanced stats card opens the same modal. Its match may be on
 * a page of the list that never loaded, so `useLookedUpMatch` finds it by id
 * and keeps it live beside the page's own rows.
 *
 * "Add result" on a fixture goes straight to the form, in Played mode: somebody
 * who came to do one thing should not have to read the fixture first.
 *
 * ── /matches?log=<id> ─────────────────────────────────────────
 *
 * What a result reminder links to. The parameter is dropped from the URL before
 * anything opens, because an overlay pushes a history entry on the current URL,
 * and one carrying `?log=` would open the sheet again on the way back.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import dayjs from "dayjs"
import { Icon } from "@iconify/react"
import { useRouter, useSearchParams } from "next/navigation"

import BackHeader from "@/shared/components/ui/BackHeader/BackHeader"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { useMyUserSports, useSportsList } from "@/features/profile/hooks/useSportsQueries"
import {
    getMatchDiaryErrorMessage,
    isMatchDiaryForbidden,
} from "../../services/matches.api"
import {
    useLookedUpMatch,
    useMatches,
    useMatchStatFields,
    useMatchSummary,
    useUpcomingMatches,
} from "../../hooks/useMatchDiary"
import { useMatchDetailState } from "../../hooks/useMatchDetailState"
import { useMatchFeatures } from "../../hooks/useMatchFeatures"
import { useMyMatchOutbox, type MatchOutboxItem } from "../../store/matchOutbox.store"
import { useMatchShareStore } from "../../store/matchShare.store"
import type { MatchEntry, MatchInsightBest, UpcomingMatch } from "../../types"
import AdvancedStatsCard from "../AdvancedStatsCard/AdvancedStatsCard"
import MatchDetailModal from "../MatchDetailModal/MatchDetailModal"
import MatchEntrySheet from "../MatchEntrySheet/MatchEntrySheet"
import PendingMatchesBar from "../PendingMatchesBar/PendingMatchesBar"
import SeasonSummaryCard, {
    SeasonSummaryCardSkeleton,
} from "../SeasonSummaryCard/SeasonSummaryCard"
import ShowcasePrompt from "../ShowcasePrompt/ShowcasePrompt"
import FixtureCard from "./FixtureCard"
import MatchDiaryFilters, {
    filterSummary,
    hasActiveFilters,
    type DiaryFilters,
    type SportOption,
} from "./MatchDiaryFilters"
import { MatchEntryCard, MatchEntryCardSkeleton } from "./MatchEntryCard"
import styles from "./MatchDiaryPage.module.css"

/** How many fixtures Up next shows before "Show all". */
const UP_NEXT_PREVIEW = 3

/**
 * What the sheet is currently doing, or null when it is closed.
 *
 * Both keys absent means "log a new match". `fixture` is its own case rather
 * than a null `entry`: a blank sheet would log a SECOND match for a fixture the
 * player already scheduled, and leave the original still asking to be logged.
 */
type SheetState = {
    entry?: MatchEntry
    fixture?: UpcomingMatch
    startPlayed?: boolean
    /** A match the server refused, back in the form to be fixed. */
    resume?: MatchOutboxItem
} | null

export default function MatchDiaryPage() {
    const [filters, setFilters] = useState<DiaryFilters>({})
    const [sheet, setSheet] = useState<SheetState>(null)
    const [showAllUpcoming, setShowAllUpcoming] = useState(false)

    const isWide = useMediaQuery("(min-width: 1024px)")

    const results = useMatches({ ...filters, status: "played" })
    const summary = useMatchSummary(filters)
    const upcoming = useUpcomingMatches()
    const { data: userSports } = useMyUserSports()
    const features = useMatchFeatures()
    const shareCard = useMatchShareStore((s) => s.open)
    const { pending } = useMyMatchOutbox()
    const router = useRouter()

    // What the log sheet can't open without. Asked for here, so it opens at a
    // ground with no signal too.
    useSportsList()
    const mainSport = userSports?.find((row) => row.is_primary) ?? userSports?.[0]
    useMatchStatFields(mainSport?.sport.id ?? "")

    const fixtures = useMemo(() => upcoming.data?.results ?? [], [upcoming.data])
    const overdue = useMemo(
        () => fixtures.filter((fixture) => fixture.is_overdue),
        [fixtures]
    )
    const ahead = useMemo(
        () => fixtures.filter((fixture) => !fixture.is_overdue),
        [fixtures]
    )

    // The full rows behind Up next. `upcoming` is lighter and does not know
    // about a note or a photo, and the detail modal renders a whole entry.
    const scheduled = useMatches(
        { status: "scheduled" },
        { enabled: fixtures.length > 0 }
    )

    const entries = useMemo(
        () => results.data?.pages.flatMap((page) => page.results) ?? [],
        [results.data?.pages]
    )
    const scheduledEntries = useMemo(
        () => scheduled.data?.pages.flatMap((page) => page.results) ?? [],
        [scheduled.data?.pages]
    )
    // A match opened from an advanced-stats "Best", when the lists above do
    // not hold it. Kept live, so the modal reading it follows an edit.
    const lookedUp = useLookedUpMatch()
    const lookedUpEntry = lookedUp.entry

    const knownEntries = useMemo(() => {
        const known = [...entries, ...scheduledEntries]
        if (lookedUpEntry && !known.some((entry) => entry.id === lookedUpEntry.id)) {
            known.push(lookedUpEntry)
        }
        return known
    }, [entries, scheduledEntries, lookedUpEntry])

    const detail = useMatchDetailState(
        knownEntries,
        Boolean(sheet) || results.isFetching || scheduled.isFetching
    )

    const sports: SportOption[] = useMemo(
        () =>
            (userSports ?? []).map((userSport) => ({
                id: userSport.sport.id,
                name: userSport.sport.name,
            })),
        [userSports]
    )

    /** The match page for an id, from the lists when they hold it. */
    const readById = async (matchId: string) => {
        const found =
            knownEntries.find((entry) => entry.id === matchId) ??
            (await lookedUp.find(matchId))
        if (found) detail.open(found)
    }

    /** "Add result" is an action: straight to the form, in Played mode. */
    const addResult = (fixture: UpcomingMatch) => {
        const loaded = scheduledEntries.find((entry) => entry.id === fixture.id)
        setSheet(
            loaded
                ? { entry: loaded, startPlayed: true }
                : { fixture, startPlayed: true }
        )
    }

    /** A match the server refused: the form again, on what was typed. */
    const fixRefused = async (item: MatchOutboxItem) => {
        if (item.kind === "create") {
            setSheet({ resume: item })
            return
        }
        const entry = await lookedUp.find(item.id)
        if (!entry) return
        setSheet({
            entry,
            resume: item,
            startPlayed: entry.status === "scheduled" && item.form.status === "played",
        })
    }

    // ── /matches?log=<id> (and log=new: the player card's "Log a match") ──

    const logId = useSearchParams().get("log")
    const handledLog = useRef<string | null>(null)
    const { find: lookUp } = lookedUp
    const { open: openDetail } = detail

    useEffect(() => {
        if (!logId) {
            handledLog.current = null
            return
        }
        if (handledLog.current === logId) return
        handledLog.current = logId

        void (async () => {
            if (logId === "new") {
                window.history.replaceState(null, "", "/matches")
                setSheet({})
                return
            }
            const found = await lookUp(logId)
            // Left the page while it was being fetched: nothing to open here.
            if (window.location.pathname !== "/matches") return
            window.history.replaceState(null, "", "/matches")
            if (!found) return
            if (found.status === "scheduled") setSheet({ entry: found, startPlayed: true })
            else openDetail(found)
        })()
    }, [logId, lookUp, openDetail])

    // ── Infinite scroll ────────────────────────────────────────

    const sentinelRef = useRef<HTMLDivElement | null>(null)
    const {
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isFetchNextPageError,
    } = results

    useEffect(() => {
        const node = sentinelRef.current
        // Quiet after a failed page: a new observer reports the sentinel at once,
        // and that would retry forever. The inline row below is the retry.
        if (!node || !hasNextPage || isFetchNextPageError) return

        const observer = new IntersectionObserver(
            (observed) => {
                if (observed[0]?.isIntersecting && !isFetchingNextPage) {
                    void fetchNextPage({ cancelRefetch: false })
                }
            },
            { rootMargin: "320px" }
        )

        observer.observe(node)
        return () => observer.disconnect()
    }, [fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError])

    // ── Month grouping ─────────────────────────────────────────

    /**
     * Grouped in render order, never sorted here. The server already returns
     * newest-first; re-sorting client-side would only ever disagree with the
     * page boundaries.
     */
    const months = useMemo(() => {
        const groups: { key: string; label: string; entries: MatchEntry[] }[] = []

        for (const entry of entries) {
            const date = dayjs(entry.date)
            const key = date.format("YYYY-MM")
            const last = groups[groups.length - 1]

            if (last?.key === key) {
                last.entries.push(entry)
            } else {
                groups.push({
                    key,
                    // The year only when it is not this one — "August" reads
                    // better than "August 2026" on a page you opened today.
                    label:
                        date.year() === dayjs().year()
                            ? date.format("MMMM")
                            : date.format("MMMM YYYY"),
                    entries: [entry],
                })
            }
        }

        return groups
    }, [entries])

    // ── Forbidden ──────────────────────────────────────────────

    // The server's own words. It already says whether the problem is the role
    // or the actor, and it says it better than a generic guard could.
    if (results.isError && isMatchDiaryForbidden(results.error)) {
        return (
            <div className={styles.page}>
                <div className={styles.headerRow}>
                    <BackHeader title="Match diary" />
                </div>
                <div className={styles.content}>
                    <div className={styles.state}>
                        <Icon icon="mdi:lock-outline" width={34} height={34} />
                        <p className={styles.stateTitle}>
                            {getMatchDiaryErrorMessage(results.error)}
                        </p>
                    </div>
                </div>
            </div>
        )
    }

    const filtered = hasActiveFilters(filters)
    const failedOutright = results.isError && entries.length === 0
    const isEmpty = !results.isLoading && !results.isError && entries.length === 0

    const season = filters.year ?? summary.data?.current_season ?? undefined

    const openReport = () => {
        if (features.of("report").locked) features.openUpgrade("report")
        else router.push(season ? `/matches/report?season=${season}` : "/matches/report")
    }

    const overview = summary.isPending ? (
        <SeasonSummaryCardSkeleton />
    ) : summary.data && summary.data.total_matches > 0 ? (
        <SeasonSummaryCard
            summary={summary.data}
            year={filters.year ?? null}
            isOwn
            onShare={
                season
                    ? () =>
                        shareCard({ kind: "season", season, sportId: filters.sportId })
                    : undefined
            }
            onPlayerCard={
                season
                    ? () => shareCard({ kind: "player", season, sportId: filters.sportId })
                    : undefined
            }
            compact={!isWide}
            stacked={isWide}
        />
    ) : null

    // Under the overview, wherever the overview is. Nothing to add up when the
    // overview itself has nothing to show.
    const advanced =
        overview !== null ? (
            <>
                <AdvancedStatsCard
                    filters={{ year: filters.year, sportId: filters.sportId }}
                    onOpenMatch={(best: MatchInsightBest) => void readById(best.match_id)}
                />
                {!summary.isPending && (
                    <button type="button" className={styles.reportBtn} onClick={openReport}>
                        <Icon
                            icon={
                                features.of("report").locked
                                    ? "mdi:lock-outline"
                                    : "mdi:file-document-outline"
                            }
                            width={18}
                            height={18}
                            aria-hidden="true"
                        />
                        Season report
                    </button>
                )}
            </>
        ) : null

    const hasRail = isWide && overview !== null
    const visibleAhead = showAllUpcoming ? ahead : ahead.slice(0, UP_NEXT_PREVIEW)

    return (
        <div className={`${styles.page} ${hasRail ? styles.pageWithRail : ""}`}>
            <div className={styles.headerRow}>
                <BackHeader title="Match diary" />

                {/* One add button at every width — icon-only below 768px. There
                    is no FAB: it landed directly above the bottom nav's own
                    "+", which opens the post composer, and two plus buttons in
                    one corner doing different things is a coin toss. */}
                <button
                    type="button"
                    className={styles.headerAddBtn}
                    onClick={() => setSheet({})}
                    aria-label="Log a match"
                >
                    <Icon icon="mdi:plus" width={18} height={18} />
                    <span className={styles.headerAddLabel}>Log a match</span>
                </button>
            </div>

            <div className={styles.layout}>
                <div className={styles.content}>
                    <PendingMatchesBar onFix={(item) => void fixRefused(item)} />
                    <ShowcasePrompt />

                    {!isWide && overview}
                    {!isWide && advanced}

                    {overdue.length > 0 && (
                        <section aria-label="Matches missing a result">
                            <ul className={styles.fixtures}>
                                {overdue.map((fixture) => (
                                    <FixtureCard
                                        key={fixture.id}
                                        fixture={fixture}
                                        waiting={pending.some((item) => item.id === fixture.id)}
                                        onOpen={(row) => void readById(row.id)}
                                        onAddResult={addResult}
                                    />
                                ))}
                            </ul>
                        </section>
                    )}

                    {ahead.length > 0 && (
                        <section>
                            <h2 className={styles.sectionTitle}>Up next</h2>
                            <ul className={styles.fixtures}>
                                {visibleAhead.map((fixture) => (
                                    <FixtureCard
                                        key={fixture.id}
                                        fixture={fixture}
                                        waiting={pending.some((item) => item.id === fixture.id)}
                                        onOpen={(row) => void readById(row.id)}
                                        onAddResult={addResult}
                                    />
                                ))}
                            </ul>

                            {ahead.length > UP_NEXT_PREVIEW && (
                                <button
                                    type="button"
                                    className={styles.showAllBtn}
                                    aria-expanded={showAllUpcoming}
                                    onClick={() =>
                                        setShowAllUpcoming((shown) => !shown)
                                    }
                                >
                                    {showAllUpcoming
                                        ? "Show fewer"
                                        : `Show all (${ahead.length})`}
                                </button>
                            )}
                        </section>
                    )}

                    {/* ── Results ── */}
                    <section className={styles.results}>
                        <h2 className={styles.sectionTitle}>Results</h2>

                        {/* Nothing to narrow on an empty diary: the card below
                            is the only thing that should be asking for attention. */}
                        {(!isEmpty || filtered) && !failedOutright && (
                            <MatchDiaryFilters
                                filters={filters}
                                sports={sports}
                                onChange={setFilters}
                            />
                        )}

                        {results.isLoading && (
                            <ul className={styles.list}>
                                {[0, 1, 2, 3, 4].map((index) => (
                                    <MatchEntryCardSkeleton key={index} />
                                ))}
                            </ul>
                        )}

                        {failedOutright && (
                            <div className={styles.state}>
                                <Icon
                                    icon="mdi:cloud-off-outline"
                                    width={34}
                                    height={34}
                                />
                                <p className={styles.stateTitle}>
                                    {getMatchDiaryErrorMessage(results.error)}
                                </p>
                                <button
                                    type="button"
                                    className={styles.stateBtn}
                                    onClick={() => void results.refetch()}
                                >
                                    Retry
                                </button>
                            </div>
                        )}

                        {isEmpty && !filtered && (
                            <div className={`${styles.state} ${styles.stateWelcome}`}>
                                <span
                                    className={styles.stateIcon}
                                    aria-hidden="true"
                                >
                                    <Icon
                                        icon="mdi:notebook-outline"
                                        width={26}
                                        height={26}
                                    />
                                </span>
                                <p className={styles.stateTitle}>
                                    Your season, in one place
                                </p>
                                <span className={styles.stateHint}>
                                    Log the score, your goals and your assists
                                    after each match. It takes about fifteen
                                    seconds, and your season adds itself up.
                                </span>
                                <button
                                    type="button"
                                    className={styles.stateBtn}
                                    onClick={() => setSheet({})}
                                >
                                    <Icon icon="mdi:plus" width={16} height={16} />
                                    Log your first match
                                </button>
                            </div>
                        )}

                        {isEmpty && filtered && (
                            <div className={styles.state}>
                                <Icon
                                    icon="mdi:filter-off-outline"
                                    width={34}
                                    height={34}
                                />
                                <p className={styles.stateTitle}>
                                    {filterSummary(filters, sports)}
                                </p>
                                <button
                                    type="button"
                                    className={styles.stateBtn}
                                    onClick={() => setFilters({})}
                                >
                                    Clear filters
                                </button>
                            </div>
                        )}

                        <div
                            className={
                                results.isPlaceholderData
                                    ? styles.monthsStale
                                    : undefined
                            }
                            aria-busy={results.isPlaceholderData}
                        >
                            {months.map((month) => (
                                <section key={month.key} className={styles.month}>
                                    <h3 className={styles.monthHeader}>
                                        {month.label}
                                    </h3>
                                    <ul className={styles.list}>
                                        {month.entries.map((entry) => (
                                            <MatchEntryCard
                                                key={entry.id}
                                                entry={entry}
                                                onOpen={detail.open}
                                            />
                                        ))}
                                    </ul>
                                </section>
                            ))}
                        </div>

                        {results.isFetchingNextPage && (
                            <ul className={styles.list}>
                                {[0, 1].map((index) => (
                                    <MatchEntryCardSkeleton key={index} />
                                ))}
                            </ul>
                        )}

                        {isFetchNextPageError && (
                            <div className={styles.loadMoreError}>
                                <span>Couldn&apos;t load more matches</span>
                                <button
                                    type="button"
                                    className={styles.loadMoreRetry}
                                    onClick={() =>
                                        void fetchNextPage({ cancelRefetch: false })
                                    }
                                >
                                    Retry
                                </button>
                            </div>
                        )}

                        {hasNextPage && <div ref={sentinelRef} aria-hidden="true" />}
                    </section>
                </div>

                {hasRail && (
                    <aside className={styles.rail} aria-label="Season overview">
                        <div className={styles.railStack}>
                            {overview}
                            {advanced}
                        </div>
                    </aside>
                )}
            </div>

            {/* Stays mounted under the sheet, so saving or one back press lands
                back on it, rendering the entry as the refreshed list holds it. */}
            <OverlayPresence>
                {detail.entry && (
                    <MatchDetailModal
                        entry={detail.entry}
                        covered={Boolean(sheet)}
                        onDeletingChange={detail.setDeleting}
                        onEdit={() => {
                            if (detail.entry) setSheet({ entry: detail.entry })
                        }}
                        onAddResult={() => {
                            if (detail.entry) {
                                setSheet({ entry: detail.entry, startPlayed: true })
                            }
                        }}
                        onClose={detail.close}
                    />
                )}
            </OverlayPresence>

            <OverlayPresence>
                {sheet && (
                    <MatchEntrySheet
                        entry={sheet.entry}
                        fixture={sheet.fixture}
                        startPlayed={sheet.startPlayed}
                        resume={sheet.resume}
                        onClose={() => setSheet(null)}
                    />
                )}
            </OverlayPresence>
        </div>
    )
}
