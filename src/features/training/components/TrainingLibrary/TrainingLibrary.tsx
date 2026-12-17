"use client"

/**
 * /training/library: every drill for the player's sport, plus their own.
 *
 * Filters live in the URL query (router.replace, no scroll), read from
 * window.location rather than useSearchParams (which would need a Suspense
 * boundary at build). Search is debounced 300 ms. The list pages on the
 * server's cursor with a sentinel.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { BackHeader, Button, Select } from "@/shared/components/ui"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"

import { useExercises, useTrainingCatalog, useTrainingHome, useTrainingSettings } from "../../hooks/useTraining"
import { DEFAULT_UNITS, type Units } from "../../types"
import { covers } from "../../utils/sports"
import { playerSportIds, primarySportId } from "../../utils/settingsOptions"
import { RetryState } from "../Controls/Controls"
import CustomExerciseSheet from "../CustomExerciseSheet/CustomExerciseSheet"
import ExerciseRow from "../ExerciseRow/ExerciseRow"
import LibraryFiltersSheet from "./LibraryFiltersSheet"
import {
    EMPTY_LIBRARY,
    libraryQuery,
    parseLibraryQuery,
    sheetFilterCount,
    toExerciseFilters,
    type LibraryState,
} from "./libraryFilters"
import styles from "./TrainingLibrary.module.css"

const SEARCH_DEBOUNCE_MS = 300

export default function TrainingLibrary() {
    const router = useRouter()
    const { data: catalog } = useTrainingCatalog()
    const { data: home } = useTrainingHome()
    const onboarded = Boolean(home?.onboarded)
    const { data: settings } = useTrainingSettings({ enabled: onboarded })
    const units: Units = settings
        ? { units_weight: settings.units_weight, units_distance: settings.units_distance }
        : DEFAULT_UNITS

    const [state, setState] = useState<LibraryState>(() =>
        typeof window === "undefined" ? EMPTY_LIBRARY : parseLibraryQuery(window.location.search)
    )
    const [search, setSearch] = useState(state.q)
    const [filtersOpen, setFiltersOpen] = useState(false)
    const [createOpen, setCreateOpen] = useState(false)

    // The latest state, for the debounced search that fires after a later tap.
    const stateRef = useRef(state)
    useEffect(() => {
        stateRef.current = state
    }, [state])

    const apply = (patch: Partial<LibraryState>) => {
        const next = { ...stateRef.current, ...patch }
        stateRef.current = next
        setState(next)
        router.replace(`/training/library${libraryQuery(next)}`, { scroll: false })
    }

    // Search: the query follows the box 300 ms after the typing stops.
    useEffect(() => {
        if (search === stateRef.current.q) return
        const timer = setTimeout(() => apply({ q: search }), SEARCH_DEBOUNCE_MS)
        return () => clearTimeout(timer)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search])

    const sports = catalog?.sports ?? []
    const sportId = state.sport || primarySportId(catalog) || ""
    const categories = useMemo(
        () => (catalog?.categories ?? []).filter((row) => covers(row.sport_ids, sportId)),
        [catalog, sportId]
    )

    const filters = toExerciseFilters(state)
    const list = useExercises(filters)
    const loadMore = () => void list.fetchNextPage({ cancelRefetch: false })
    const sentinel = useLoadMoreSentinel({
        hasNextPage: Boolean(list.hasNextPage),
        isFetchingNextPage: list.isFetchingNextPage,
        isError: list.isFetchNextPageError,
        fetchNextPage: loadMore,
    })

    const rows = useMemo(() => {
        const seen = new Set<string>()
        return (list.data?.pages ?? []).flatMap((page) => page.results).filter((row) => {
            if (seen.has(row.id)) return false
            seen.add(row.id)
            return true
        })
    }, [list.data])

    const sheetCount = sheetFilterCount(state)
    const anyFilter = Boolean(state.q.trim() || state.category || sheetCount)
    const clearFilters = () => {
        setSearch("")
        apply({ q: "", category: "", level: "", space: "", measure: "", equipment: [], fits: false })
    }

    return (
        <div className={styles.page}>
            <div className={styles.top}>
                <div className={styles.headerRow}>
                    <BackHeader title="Library" fallback="/training" />
                    <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<Icon icon="mdi:plus" width={18} height={18} aria-hidden="true" />}
                        onClick={() => setCreateOpen(true)}
                    >
                        Create exercise
                    </Button>
                </div>

                <div className={styles.searchRow}>
                    <label className={styles.search}>
                        <Icon icon="mdi:magnify" width={20} height={20} aria-hidden="true" />
                        <input
                            type="search"
                            className={styles.searchInput}
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search drills"
                            aria-label="Search drills"
                            maxLength={80}
                            enterKeyHint="search"
                        />
                    </label>
                    <button
                        type="button"
                        className={styles.filtersBtn}
                        onClick={() => setFiltersOpen(true)}
                        aria-label={sheetCount ? `Filters, ${sheetCount} on` : "Filters"}
                    >
                        <Icon icon="mdi:tune-variant" width={20} height={20} aria-hidden="true" />
                        {sheetCount > 0 && <span className={styles.badge}>{sheetCount}</span>}
                    </button>
                </div>

                <div className={styles.tabs} role="tablist" aria-label="Which exercises">
                    {(["all", "mine"] as const).map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={state.tab === tab}
                            className={styles.tab}
                            data-on={state.tab === tab ? "" : undefined}
                            onClick={() => apply({ tab })}
                        >
                            {tab === "all" ? "All" : "My exercises"}
                        </button>
                    ))}
                </div>

                {sports.length > 1 && (
                    <div className={styles.sportRow}>
                        <Select
                            aria-label="Sport"
                            options={sports.map((sport) => ({ value: sport.id, label: sport.name }))}
                            value={sportId}
                            onChange={(value: string) => {
                                const still = (catalog?.categories ?? []).find((row) => row.key === state.category)
                                apply({
                                    sport: value,
                                    ...(still && !covers(still.sport_ids, value) ? { category: "" } : {}),
                                })
                            }}
                            size="sm"
                            sheetTitle="Sport"
                        />
                    </div>
                )}

                <div className={styles.categories} role="radiogroup" aria-label="Category">
                    <button
                        type="button"
                        role="radio"
                        aria-checked={!state.category}
                        className={styles.categoryChip}
                        data-on={!state.category ? "" : undefined}
                        onClick={() => apply({ category: "" })}
                    >
                        All
                    </button>
                    {categories.map((row) => (
                        <button
                            key={row.key}
                            type="button"
                            role="radio"
                            aria-checked={state.category === row.key}
                            className={styles.categoryChip}
                            data-on={state.category === row.key ? "" : undefined}
                            onClick={() => apply({ category: state.category === row.key ? "" : row.key })}
                        >
                            {row.icon && <Icon icon={row.icon} width={16} height={16} aria-hidden="true" />}
                            {row.name}
                        </button>
                    ))}
                </div>
            </div>

            <div className={styles.listWrap}>
                {list.isError && !list.data ? (
                    <RetryState message="Couldn't load the library." onRetry={() => void list.refetch()} />
                ) : !list.data ? (
                    <div className={styles.rows} aria-busy="true">
                        {[0, 1, 2, 3, 4].map((index) => (
                            <span key={index} className={styles.rowSkeleton} />
                        ))}
                    </div>
                ) : rows.length === 0 ? (
                    state.tab === "mine" && !anyFilter ? (
                        <div className={styles.empty}>
                            <p>Make your own drill: name it and pick how you log it.</p>
                            <Button variant="brand" size="sm" onClick={() => setCreateOpen(true)}>
                                Create exercise
                            </Button>
                        </div>
                    ) : (
                        <div className={styles.empty}>
                            <p>No drills match these filters.</p>
                            {anyFilter && (
                                <Button variant="outline" size="sm" onClick={clearFilters}>
                                    Clear filters
                                </Button>
                            )}
                        </div>
                    )
                ) : (
                    <>
                        <div className={styles.rows}>
                            {rows.map((exercise) => (
                                <ExerciseRow key={exercise.id} exercise={exercise} catalog={catalog} units={units} />
                            ))}
                        </div>
                        {list.isFetchNextPageError ? (
                            <div className={styles.moreError}>
                                <span>Couldn&apos;t load more drills</span>
                                <Button variant="ghost" size="sm" onClick={loadMore}>
                                    Try again
                                </Button>
                            </div>
                        ) : (
                            <div ref={sentinel} className={styles.sentinel} aria-hidden="true">
                                {list.isFetchingNextPage && <span className={styles.rowSkeleton} />}
                            </div>
                        )}
                    </>
                )}
            </div>

            <OverlayPresence>
                {filtersOpen && (
                    <LibraryFiltersSheet
                        state={state}
                        catalog={catalog}
                        sportIds={sportId ? [sportId] : playerSportIds(catalog)}
                        onboarded={onboarded}
                        onApply={(next) => apply(next)}
                        onClose={() => setFiltersOpen(false)}
                    />
                )}
            </OverlayPresence>

            <OverlayPresence>
                {createOpen && (
                    <CustomExerciseSheet
                        units={units}
                        onClose={() => setCreateOpen(false)}
                        onCreated={(exercise) => router.push(`/training/exercises/${exercise.id}`)}
                    />
                )}
            </OverlayPresence>
        </div>
    )
}
