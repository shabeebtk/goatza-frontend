"use client"

/**
 * Picking exercises for a routine or the session in progress. Full height on
 * a phone, a dialog from 768px. The same rows and the same query as the
 * library. Several can be picked; each shows a check and its pick order, and
 * they come back in that order. A locked Pro drill can't be picked: a tap
 * opens the upgrade sheet. "Create exercise" makes a custom one, which comes
 * back already picked. Never more than the caller's `room`.
 */

import { useEffect, useMemo, useState } from "react"
import { Icon } from "@iconify/react"

import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"
import { Button } from "@/shared/components/ui"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { keepFocusProps } from "@/shared/hooks/keepFocus"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useExercises, useTrainingCatalog } from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import type { ExerciseFilters, ExerciseItem } from "../../types"
import { primarySportId } from "../../utils/settingsOptions"
import { covers } from "../../utils/sports"
import { RetryState } from "../Controls/Controls"
import CustomExerciseSheet from "../CustomExerciseSheet/CustomExerciseSheet"
import { ExerciseRowBody } from "../ExerciseRow/ExerciseRow"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./ExercisePicker.module.css"

const SEARCH_DEBOUNCE_MS = 300

export const pickerLimitMessage = (max: number) => `You can add up to ${max} exercises.`

export default function ExercisePicker({
    room,
    max = 30,
    onPick,
    onClose,
    title = "Add exercises",
}: {
    /** How many more the caller can take. */
    room: number
    /** The caller's whole limit, for the sentence. */
    max?: number
    onPick: (items: ExerciseItem[]) => void
    onClose: () => void
    title?: string
}) {
    const { show } = useToast()
    const { data: catalog } = useTrainingCatalog()
    const { units } = useTrainingUnits()
    const openUpgrade = useTrainingUpgrade()

    const [search, setSearch] = useState("")
    const [query, setQuery] = useState("")
    const [category, setCategory] = useState<string | null>(null)
    const [mine, setMine] = useState(false)
    const [fits, setFits] = useState(false)
    const [picked, setPicked] = useState<ExerciseItem[]>([])
    const [creating, setCreating] = useState(false)

    useEffect(() => {
        const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [search])

    const sportId = primarySportId(catalog) ?? ""
    const categories = useMemo(
        () => (catalog?.categories ?? []).filter((row) => !sportId || covers(row.sport_ids, sportId)),
        [catalog, sportId]
    )

    const filters: ExerciseFilters = {
        category: category ?? undefined,
        q: query || undefined,
        mine: mine || undefined,
        fits: fits || undefined,
    }
    const list = useExercises(filters)
    const sentinel = useLoadMoreSentinel({
        hasNextPage: Boolean(list.hasNextPage),
        isFetchingNextPage: list.isFetchingNextPage,
        isError: list.isFetchNextPageError,
        fetchNextPage: () => void list.fetchNextPage({ cancelRefetch: false }),
    })
    const rows = list.data?.pages.flatMap((page) => page.results) ?? []

    const order = (id: string) => picked.findIndex((row) => row.id === id)

    const toggle = (item: ExerciseItem) => {
        if (item.locked) {
            openUpgrade("library")
            return
        }
        if (order(item.id) >= 0) {
            setPicked((list) => list.filter((row) => row.id !== item.id))
            return
        }
        if (picked.length >= room) {
            show({ title: pickerLimitMessage(max), variant: "error" })
            return
        }
        setPicked((list) => [...list, item])
    }

    return (
        <>
            <TrainingSheet
                title={title}
                onClose={onClose}
                size="full"
                footer={(close) => (
                    <Button
                        fullWidth
                        disabled={picked.length === 0}
                        onClick={() => {
                            onPick(picked)
                            close()
                        }}
                    >
                        {picked.length ? `Add ${picked.length}` : "Add"}
                    </Button>
                )}
            >
                {() => (
                    <div className={styles.body}>
                        <div className={styles.controls}>
                            <label className={styles.search}>
                                <Icon icon="mdi:magnify" width={20} height={20} aria-hidden="true" />
                                <input
                                    type="search"
                                    className={styles.searchInput}
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search exercises"
                                    aria-label="Search exercises"
                                    enterKeyHint="search"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        className={styles.clear}
                                        aria-label="Clear search"
                                        onClick={() => setSearch("")}
                                        {...keepFocusProps}
                                    >
                                        <Icon icon="mdi:close-circle" width={18} height={18} />
                                    </button>
                                )}
                            </label>

                            <div className={styles.chipRow} role="group" aria-label="Show">
                                <button
                                    type="button"
                                    className={styles.chip}
                                    aria-pressed={!mine}
                                    onClick={() => setMine(false)}
                                >
                                    All
                                </button>
                                <button
                                    type="button"
                                    className={styles.chip}
                                    aria-pressed={mine}
                                    onClick={() => setMine(true)}
                                >
                                    My exercises
                                </button>
                                <button
                                    type="button"
                                    className={styles.chip}
                                    aria-pressed={fits}
                                    onClick={() => setFits((on) => !on)}
                                >
                                    <Icon icon="mdi:check-circle-outline" width={16} height={16} aria-hidden="true" />
                                    Fits my setup
                                </button>
                            </div>

                            {categories.length > 0 && (
                                <div className={styles.chipRow} role="radiogroup" aria-label="Category">
                                    {categories.map((row) => {
                                        const on = category === row.key
                                        return (
                                            <button
                                                key={row.key}
                                                type="button"
                                                role="radio"
                                                aria-checked={on}
                                                className={styles.chip}
                                                onClick={() => setCategory(on ? null : row.key)}
                                            >
                                                {row.name}
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                        </div>

                        <button type="button" className={styles.create} onClick={() => setCreating(true)}>
                            <span className={styles.createIcon} aria-hidden="true">
                                <Icon icon="mdi:plus" width={20} height={20} />
                            </span>
                            Create exercise
                        </button>

                        {list.isPending ? (
                            <div className={styles.list} aria-busy="true">
                                {[0, 1, 2, 3].map((i) => (
                                    <div key={i} className={styles.skeleton} />
                                ))}
                            </div>
                        ) : list.isError && !list.data ? (
                            <RetryState message="Couldn't load exercises." onRetry={() => void list.refetch()} />
                        ) : rows.length === 0 ? (
                            <p className={styles.empty}>
                                {mine ? "You haven't made any exercises yet." : "No exercises match that."}
                            </p>
                        ) : (
                            <ul className={styles.list}>
                                {rows.map((item) => {
                                    const position = order(item.id)
                                    const on = position >= 0
                                    return (
                                        <li key={item.id}>
                                            <button
                                                type="button"
                                                className={styles.row}
                                                aria-pressed={item.locked ? undefined : on}
                                                aria-label={item.locked ? `${item.name}, Pro drill. Unlock with Pro` : undefined}
                                                data-on={on ? "" : undefined}
                                                onClick={() => toggle(item)}
                                            >
                                                <ExerciseRowBody exercise={item} catalog={catalog} units={units} />
                                                <span className={styles.check} aria-hidden="true">
                                                    {item.locked ? (
                                                        <Icon icon="mdi:lock-outline" width={18} height={18} />
                                                    ) : on ? (
                                                        <span className={styles.order}>{position + 1}</span>
                                                    ) : null}
                                                </span>
                                            </button>
                                        </li>
                                    )
                                })}
                            </ul>
                        )}
                        {list.hasNextPage && <div ref={sentinel} className={styles.sentinel} aria-hidden="true" />}
                        {list.isFetchNextPageError && (
                            <RetryState message="Couldn't load more." onRetry={() => void list.fetchNextPage()} />
                        )}
                    </div>
                )}
            </TrainingSheet>

            <OverlayPresence>
                {creating && (
                    <CustomExerciseSheet
                        units={units}
                        onClose={() => setCreating(false)}
                        onCreated={(exercise) => {
                            setPicked((list) => {
                                if (list.length >= room) {
                                    show({ title: pickerLimitMessage(max), variant: "error" })
                                    return list
                                }
                                return [...list, exercise]
                            })
                        }}
                    />
                )}
            </OverlayPresence>
        </>
    )
}
