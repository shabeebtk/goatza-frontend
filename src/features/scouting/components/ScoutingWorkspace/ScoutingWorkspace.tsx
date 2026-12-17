"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"
import Button from "@/shared/components/ui/Button/Button"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import Select from "@/shared/components/ui/Select/Select"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { useNavigation } from "@/shared/services/navigation.service"

import {
  useCreateWatchlist,
  useDeleteWatchlist,
  useMoveWatchlistEntry,
  useRemoveWatchlistEntry,
  useRenameWatchlist,
  useReorderWatchlists,
  useScoutingOverview,
  useWatchlistEntries,
} from "../../hooks/useScouting"
import { useScoutUpgrade } from "../../hooks/useScoutUpgrade"
import {
  filtersQuery,
  hasActiveFilters,
  readFilters,
  scoutingErrorCode,
  scoutingErrorSentence,
} from "../../scouting"
import {
  COMPARE_MAX,
  DEFAULT_FILTERS,
  SORT_OPTIONS,
  type EntryFilters,
  type ScoutSort,
  type WatchlistEntry,
  type WatchlistSummary,
} from "../../types"
import EntryCard from "../EntryCard/EntryCard"
import EntrySheet from "../EntrySheet/EntrySheet"
import {
  EntryActionsSheet,
  ListMenuSheet,
  ListNameSheet,
  MoveSheet,
} from "../ListSheets/ListSheets"
import styles from "./ScoutingWorkspace.module.css"

export const WORKSPACE_LINE = "Keep track of the players you're watching"
export const EMPTY_LINE = "No players yet. Find players in Explore and tap Watch on their profile."
const SEARCH_DEBOUNCE_MS = 300

const RATING_OPTIONS = [
  // "Rating", not "Any rating": the three selects share a 360px row and the
  // longer word was cut to "Any r…".
  { value: "", label: "Rating" },
  ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: n === 5 ? "Rated 5" : `Rated ${n}+` })),
]

type Sheet =
  | { kind: "entry"; entry: WatchlistEntry }
  | { kind: "actions"; entry: WatchlistEntry }
  | { kind: "move"; entry: WatchlistEntry }
  | { kind: "newList" }
  | { kind: "rename"; list: WatchlistSummary }
  | { kind: "listMenu"; list: WatchlistSummary }
  | null

type Ask =
  | { kind: "removeEntry"; entry: WatchlistEntry }
  | { kind: "deleteList"; list: WatchlistSummary }
  | null

/**
 * The coach's or scout's workspace: their lists, the players on them, and (Pro)
 * notes, ratings, tags, stages, compare and the printable report. The filters
 * live in the URL. A Free account reads everything it has and can remove; the
 * Pro actions carry a PRO tag and open the upgrade sheet.
 */
export default function ScoutingWorkspace({ title }: { title: string }) {
  const router = useRouter()
  const pathname = usePathname() || "/scouting"
  const searchParams = useSearchParams()
  const toast = useToast()
  const { toProfile } = useNavigation()
  const openUpgrade = useScoutUpgrade()

  const overview = useScoutingOverview()
  const data = overview.data
  const pro = !!data?.pro
  const lists = useMemo(
    () => [...(data?.lists ?? [])].sort((a, b) => a.order - b.order),
    [data?.lists]
  )

  const filters = useMemo(() => readFilters(searchParams), [searchParams])
  const listParam = searchParams?.get("list") ?? null
  const currentList =
    lists.find((list) => list.id === listParam) ?? lists.find((list) => list.is_default) ?? lists[0]
  const listId = currentList?.id ?? null

  const go = useCallback(
    (nextListId: string | null, next: EntryFilters) => {
      const query = filtersQuery(nextListId, next)
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [pathname, router]
  )
  const setFilters = (patch: Partial<EntryFilters>) => go(listId, { ...filters, ...patch })

  // Search: typed here, written to the URL 300 ms after the last key.
  const [search, setSearch] = useState(filters.q)
  const latest = useRef({ filters, listId, go })
  useEffect(() => {
    latest.current = { filters, listId, go }
  })
  useEffect(() => {
    if (search === latest.current.filters.q) return
    const timer = window.setTimeout(() => {
      const { filters: now, listId: currentId, go: navigate } = latest.current
      navigate(currentId, { ...now, q: search })
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  const entries = useWatchlistEntries(listId, filters)
  const rows = (entries.data?.pages ?? []).flatMap((page) => page.results)
  const loadMore = useCallback(
    () => entries.fetchNextPage({ cancelRefetch: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries.fetchNextPage]
  )
  const sentinelRef = useLoadMoreSentinel({
    hasNextPage: !!entries.hasNextPage,
    isFetchingNextPage: entries.isFetchingNextPage,
    isError: entries.isFetchNextPageError,
    fetchNextPage: loadMore,
  })

  const [sheet, setSheet] = useState<Sheet>(null)
  const [ask, setAsk] = useState<Ask>(null)
  const [nameError, setNameError] = useState<string | undefined>()
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<string[]>([])

  const createList = useCreateWatchlist()
  const renameList = useRenameWatchlist()
  const deleteList = useDeleteWatchlist()
  const reorder = useReorderWatchlists()
  const removeEntry = useRemoveWatchlistEntry()
  const moveEntry = useMoveWatchlistEntry()

  const pickList = (id: string) => {
    if (id === listId) return
    setSelectMode(false)
    setSelected([])
    go(id, filters)
  }

  const toggleSelected = (entryId: string) => {
    if (selected.includes(entryId)) {
      setSelected(selected.filter((id) => id !== entryId))
      return
    }
    if (selected.length >= COMPARE_MAX) {
      toast.show({ title: `Compare up to ${COMPARE_MAX} players`, variant: "info" })
      return
    }
    setSelected([...selected, entryId])
  }

  const startSelect = (entryId?: string) => {
    if (!pro) {
      openUpgrade()
      return
    }
    setSelectMode(true)
    setSelected(entryId ? [entryId] : [])
  }

  const stopSelect = () => {
    setSelectMode(false)
    setSelected([])
  }

  const saveName = (name: string, close: () => void) => {
    setNameError(undefined)
    const onError = (err: unknown) => {
      if (scoutingErrorCode(err) === "invalid" || scoutingErrorCode(err) === "list_limit") {
        setNameError(scoutingErrorSentence(err))
      }
    }
    if (sheet?.kind === "rename") {
      renameList.mutate({ listId: sheet.list.id, name }, { onSuccess: () => close(), onError })
    } else {
      createList.mutate(name, {
        onSuccess: (list) => {
          close()
          whenHistorySettled(() => go(list.id, DEFAULT_FILTERS))
        },
        onError,
      })
    }
  }

  const moveList = (list: WatchlistSummary, direction: -1 | 1) => {
    const ids = lists.map((item) => item.id)
    const from = ids.indexOf(list.id)
    const to = from + direction
    if (from < 0 || to < 0 || to >= ids.length) return
    ;[ids[from], ids[to]] = [ids[to], ids[from]]
    reorder.mutate(ids)
  }

  const confirmAsk = () => {
    if (ask?.kind === "removeEntry") {
      const { entry } = ask
      removeEntry.mutate(
        { entryId: entry.id, listId: entry.list_id },
        {
          onSuccess: () => {
            toast.show({ title: `${entry.player.name} removed`, variant: "success" })
            setSheet((current) =>
              current?.kind === "entry" && current.entry.id === entry.id ? null : current
            )
          },
          onError: (err) =>
            toast.show({ title: "Couldn't remove", message: scoutingErrorSentence(err), variant: "error" }),
        }
      )
    } else if (ask?.kind === "deleteList") {
      const { list } = ask
      deleteList.mutate(list.id, {
        onSuccess: () => {
          toast.show({ title: `${list.name} deleted`, variant: "success" })
          whenHistorySettled(() => go(null, DEFAULT_FILTERS))
        },
      })
    }
    setAsk(null)
  }

  const stageChips = data?.stages ?? []
  const tagOptions = [
    { value: "", label: "All tags" },
    ...(data?.tags ?? []).map((tag) => ({ value: tag, label: tag })),
  ]
  if (filters.tag && !data?.tags.includes(filters.tag)) {
    tagOptions.push({ value: filters.tag, label: filters.tag })
  }

  const showMeter = !!data && !pro && data.limit !== null
  const filtered = hasActiveFilters(filters)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.line}>{WORKSPACE_LINE}</p>
      </header>

      {showMeter && data && (
        <div className={styles.meter}>
          <div className={styles.meterText}>
            <span>
              {data.total_players} of {data.limit} players
            </span>
            <button type="button" className={styles.meterLink} onClick={openUpgrade}>
              More with Pro
            </button>
          </div>
          <div
            className={styles.meterTrack}
            role="progressbar"
            aria-label="Players on your watchlists"
            aria-valuemin={0}
            aria-valuemax={data.limit ?? 0}
            aria-valuenow={Math.min(data.total_players, data.limit ?? 0)}
          >
            <span
              className={styles.meterFill}
              style={{
                width: `${Math.min(100, (data.total_players / Math.max(1, data.limit ?? 1)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {overview.isLoading ? (
        <div className={styles.skeletons} aria-busy="true" aria-label="Loading your lists">
          <span className={styles.skeletonChips} />
          <span className={styles.skeleton} />
          <span className={styles.skeleton} />
        </div>
      ) : overview.isError || !data ? (
        <div className={styles.calm} role="alert">
          <p>Couldn&apos;t load your watchlists.</p>
          <Button variant="outline" size="sm" onClick={() => overview.refetch()} loading={overview.isRefetching}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <div className={styles.listBar}>
            <div className={styles.listChips} role="tablist" aria-label="Your lists">
              {lists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  role="tab"
                  aria-selected={list.id === listId}
                  className={`${styles.listChip} ${list.id === listId ? styles.listChipOn : ""}`}
                  onClick={() => pickList(list.id)}
                >
                  <span className={styles.listName}>{list.name}</span>
                  <span className={styles.listCount}>{list.count}</span>
                </button>
              ))}
              <button
                type="button"
                className={styles.newList}
                onClick={() => {
                  if (!pro) return openUpgrade()
                  setNameError(undefined)
                  setSheet({ kind: "newList" })
                }}
              >
                <Icon icon="mdi:plus" width={16} height={16} aria-hidden="true" />
                New list
                {!pro && <ProBadge size="sm" />}
              </button>
            </div>
            {currentList && (
              <button
                type="button"
                className={styles.listMore}
                aria-label={`Options for ${currentList.name}`}
                onClick={() => setSheet({ kind: "listMenu", list: currentList })}
              >
                <Icon icon="mdi:dots-horizontal" width={22} height={22} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className={styles.filters}>
            <label className={styles.search}>
              <Icon icon="mdi:magnify" width={18} height={18} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or username"
                aria-label="Search this list"
                enterKeyHint="search"
              />
            </label>

            <div className={styles.stageChips} role="group" aria-label="Stage">
              <button
                type="button"
                className={`${styles.stageChip} ${!filters.stage ? styles.stageChipOn : ""}`}
                aria-pressed={!filters.stage}
                onClick={() => setFilters({ stage: "" })}
              >
                All
              </button>
              {stageChips.map((stage) => (
                <button
                  key={stage.key}
                  type="button"
                  className={`${styles.stageChip} ${filters.stage === stage.key ? styles.stageChipOn : ""}`}
                  aria-pressed={filters.stage === stage.key}
                  onClick={() => setFilters({ stage: filters.stage === stage.key ? "" : stage.key })}
                >
                  {stage.label}
                </button>
              ))}
            </div>

            <div className={styles.selects}>
              <Select
                size="sm"
                options={tagOptions}
                value={filters.tag}
                onChange={(tag) => setFilters({ tag })}
                aria-label="Tag"
                sheetTitle="Tag"
              />
              <Select
                size="sm"
                options={RATING_OPTIONS}
                value={filters.minRating ? String(filters.minRating) : ""}
                onChange={(value) => setFilters({ minRating: value ? Number(value) : null })}
                aria-label="Rating"
                sheetTitle="Rating"
              />
              <Select
                size="sm"
                options={SORT_OPTIONS}
                value={filters.sort}
                onChange={(sort) => setFilters({ sort: sort as ScoutSort })}
                aria-label="Sort"
                sheetTitle="Sort by"
              />
            </div>
          </div>

          <div className={styles.listHead}>
            <p className={styles.listHeadCount}>
              {currentList ? `${currentList.count} ${currentList.count === 1 ? "player" : "players"}` : ""}
            </p>
            {selectMode ? (
              <button type="button" className={styles.textButton} onClick={stopSelect}>
                Cancel
              </button>
            ) : (
              <button
                type="button"
                className={styles.textButton}
                onClick={() => startSelect()}
                disabled={pro && rows.length < 2}
              >
                <Icon icon="mdi:compare-horizontal" width={18} height={18} aria-hidden="true" />
                Compare
                {!pro && <ProBadge size="sm" />}
              </button>
            )}
          </div>

          {entries.isLoading ? (
            <div className={styles.skeletons} aria-busy="true" aria-label="Loading players">
              <span className={styles.skeleton} />
              <span className={styles.skeleton} />
              <span className={styles.skeleton} />
            </div>
          ) : entries.isError && !entries.data ? (
            <div className={styles.calm} role="alert">
              <p>Couldn&apos;t load this list.</p>
              <Button variant="outline" size="sm" onClick={() => entries.refetch()} loading={entries.isRefetching}>
                Try again
              </Button>
            </div>
          ) : rows.length === 0 ? (
            filtered ? (
              <div className={styles.empty}>
                <p>No players match these filters.</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("")
                    go(listId, { ...DEFAULT_FILTERS, sort: filters.sort })
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : (
              <div className={styles.empty}>
                <Icon icon="mdi:binoculars" width={32} height={32} aria-hidden="true" />
                <p>{EMPTY_LINE}</p>
                <Button href="/explore/players" variant="brand" size="sm">
                  Find players
                </Button>
              </div>
            )
          ) : (
            <>
              <ul className={styles.entries}>
                {rows.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    stages={data.stages}
                    selectMode={selectMode}
                    selected={selected.includes(entry.id)}
                    onOpen={() => setSheet({ kind: "entry", entry })}
                    onMore={() => setSheet({ kind: "actions", entry })}
                    onToggle={() => toggleSelected(entry.id)}
                    onLongPress={pro ? () => startSelect(entry.id) : undefined}
                  />
                ))}
              </ul>
              {entries.hasNextPage && (
                <div className={styles.more}>
                  <div ref={sentinelRef} aria-hidden="true" />
                  {entries.isFetchNextPageError && <p className={styles.moreError}>Couldn&apos;t load more.</p>}
                  <Button variant="outline" size="sm" onClick={loadMore} loading={entries.isFetchingNextPage}>
                    {entries.isFetchNextPageError ? "Try again" : "Load more"}
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {selectMode && (
        <>
          <div className={styles.compareSpace} aria-hidden="true" />
          <div className={styles.compareBar}>
            <p className={styles.compareHint}>
              {selected.length < 2 ? "Pick 2 or 3 players" : `${selected.length} picked`}
            </p>
            <Button
              variant="brand"
              size="sm"
              disabled={selected.length < 2}
              onClick={() => router.push(`/scouting/compare?ids=${selected.join(",")}`)}
            >
              Compare ({selected.length})
            </Button>
          </div>
        </>
      )}

      <OverlayPresence>
        {sheet?.kind === "entry" && (
          <EntrySheet
            entry={sheet.entry}
            pro={pro}
            stages={data?.stages}
            tagSuggestions={data?.tags ?? []}
            profileHref={toProfile(sheet.entry.player.username)}
            onClose={() => setSheet(null)}
            onRemove={() => setAsk({ kind: "removeEntry", entry: sheet.entry })}
          />
        )}
      </OverlayPresence>

      <OverlayPresence>
        {sheet?.kind === "actions" && (
          <EntryActionsSheet
            name={sheet.entry.player.name}
            pro={pro}
            profileHref={toProfile(sheet.entry.player.username)}
            onEdit={() => setSheet({ kind: "entry", entry: sheet.entry })}
            onMove={() => setSheet({ kind: "move", entry: sheet.entry })}
            onRemove={() => setAsk({ kind: "removeEntry", entry: sheet.entry })}
            onUpgrade={openUpgrade}
            onClose={() => setSheet((current) => (current?.kind === "actions" ? null : current))}
          />
        )}
      </OverlayPresence>

      <OverlayPresence>
        {sheet?.kind === "move" && (
          <MoveSheet
            lists={lists}
            currentListId={sheet.entry.list_id}
            onPick={(toListId) =>
              moveEntry.mutate(
                { entryId: sheet.entry.id, fromListId: sheet.entry.list_id, toListId },
                {
                  onSuccess: () =>
                    toast.show({
                      title: `Moved to ${lists.find((list) => list.id === toListId)?.name ?? "the list"}`,
                      variant: "success",
                    }),
                }
              )
            }
            onClose={() => setSheet((current) => (current?.kind === "move" ? null : current))}
          />
        )}
      </OverlayPresence>

      <OverlayPresence>
        {(sheet?.kind === "newList" || sheet?.kind === "rename") && (
          <ListNameSheet
            title={sheet.kind === "rename" ? "Rename list" : "New list"}
            initial={sheet.kind === "rename" ? sheet.list.name : ""}
            saving={createList.isPending || renameList.isPending}
            error={nameError}
            onSave={saveName}
            onClose={() => setSheet(null)}
          />
        )}
      </OverlayPresence>

      <OverlayPresence>
        {sheet?.kind === "listMenu" && (
          <ListMenuSheet
            list={sheet.list}
            pro={pro}
            isFirst={lists[0]?.id === sheet.list.id}
            isLast={lists[lists.length - 1]?.id === sheet.list.id}
            onRename={() => {
              setNameError(undefined)
              setSheet({ kind: "rename", list: sheet.list })
            }}
            onMove={(direction) => moveList(sheet.list, direction)}
            onPrint={(navigateAway) => {
              const sort = filters.sort === "added" ? "" : `?sort=${filters.sort}`
              navigateAway(`/scouting/lists/${sheet.list.id}/report${sort}`)
            }}
            onDelete={() => setAsk({ kind: "deleteList", list: sheet.list })}
            onUpgrade={openUpgrade}
            onClose={() => setSheet((current) => (current?.kind === "listMenu" ? null : current))}
          />
        )}
      </OverlayPresence>

      <ConfirmDialog
        open={ask !== null}
        title={ask?.kind === "deleteList" ? `Delete ${ask.list.name}?` : `Remove ${ask?.kind === "removeEntry" ? ask.entry.player.name : ""}?`}
        message={
          ask?.kind === "deleteList"
            ? "The list and every player on it go, with their notes, ratings and tags. This can't be undone."
            : "They come off this list, with your note, rating and tags. The player is never told."
        }
        confirmLabel={ask?.kind === "deleteList" ? "Delete list" : "Remove"}
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={confirmAsk}
        onCancel={() => setAsk(null)}
      />

      <p className={styles.privacy}>
        <Icon icon="mdi:lock-outline" width={14} height={14} aria-hidden="true" />
        Only you can see your watchlists. Players are never told.{" "}
        <Link href="/explore/players" className={styles.privacyLink}>
          Explore players
        </Link>
      </p>
    </div>
  )
}
