"use client"

/**
 * /training/routines/[id]: one routine. What it is, its items (circuits drawn
 * in one bracket), and what the player can do with it:
 * - their own: Start, Edit, ⋯ Duplicate / Delete;
 * - a Goatza routine: Start and Save to my routines (a copy). A locked one
 *   still shows its items, but both buttons open the upgrade sheet.
 * A removed exercise reads "Removed" and is left out when starting.
 */

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { BackHeader, Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useCopyRoutine, useDeleteRoutine, useRoutine, useTrainingCatalog } from "../../hooks/useTraining"
import { useRoutineRoom } from "../../hooks/useRoutineRoom"
import { useStartSession } from "../../hooks/useStartSession"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import { getTrainingErrorMessage, isPlanRefusal, isTrainingNotFound } from "../../trainingErrors"
import type { Catalog, RoutineDetail as Routine, RoutineEntry } from "../../types"
import { DEFAULT_CATEGORY_ICON, equipmentLabel, levelLabel, spaceLabel } from "../../utils/catalogLabels"
import { formatDuration, formatTarget } from "../../utils/format"
import { circuitBlocks } from "../../utils/routineItems"
import { RetryState } from "../Controls/Controls"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./RoutineDetail.module.css"

const focusLabel = (catalog: Catalog | undefined, key: string) =>
    catalog?.goals.find((row) => row.key === key)?.name ??
    catalog?.categories.find((row) => row.key === key)?.name ??
    key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())

export function routineTags(routine: Routine, catalog: Catalog | undefined): string[] {
    const sports = catalog?.sports ?? []
    const sportNames =
        sports.length > 1
            ? routine.sport_ids.length
                ? routine.sport_ids.map((id) => sports.find((sport) => sport.id === id)?.name).filter(Boolean)
                : ["Every sport"]
            : []
    return [
        routine.level ? levelLabel(catalog, routine.level) : null,
        routine.focus ? focusLabel(catalog, routine.focus) : null,
        routine.estimated_minutes ? `${routine.estimated_minutes} min` : null,
        ...routine.equipment.map((key) => equipmentLabel(catalog, key)),
        ...routine.spaces.map((key) => spaceLabel(catalog, key)),
        ...sportNames,
    ].filter((tag): tag is string => Boolean(tag))
}

export default function RoutineDetail({ routineId }: { routineId: string }) {
    const router = useRouter()
    const { show } = useToast()
    const query = useRoutine(routineId)
    const { data: catalog } = useTrainingCatalog()
    const { units } = useTrainingUnits()
    const upgrade = useTrainingUpgrade()
    const hasRoom = useRoutineRoom()
    const copy = useCopyRoutine()
    const remove = useDeleteRoutine()
    const start = useStartSession()
    const [menuOpen, setMenuOpen] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)

    const routine = query.data

    if (query.isPending) {
        return (
            <div className={styles.page}>
                <BackHeader title="Routine" fallback="/training" />
                <div className={styles.body} aria-busy="true">
                    <div className={styles.skeleton} data-size="title" />
                    <div className={styles.skeleton} data-size="row" />
                    <div className={styles.skeleton} data-size="row" />
                    <div className={styles.skeleton} data-size="row" />
                </div>
            </div>
        )
    }

    if (query.isError || !routine) {
        return (
            <div className={styles.page}>
                <BackHeader title="Routine" fallback="/training" />
                <div className={styles.body}>
                    {isTrainingNotFound(query.error) ? (
                        <div className={styles.empty}>
                            <Icon icon="mdi:format-list-bulleted" width={32} height={32} aria-hidden="true" />
                            <p>This routine isn&apos;t available.</p>
                            <Button as="a" href="/training" variant="outline" size="sm">
                                Back to training
                            </Button>
                        </div>
                    ) : (
                        <RetryState
                            message={getTrainingErrorMessage(query.error, "Couldn't load this routine.")}
                            onRetry={() => void query.refetch()}
                        />
                    )}
                </div>
            </div>
        )
    }

    const mine = !routine.is_official
    const tags = routineTags(routine, catalog)
    const available = routine.items.filter((item) => item.exercise.available)

    const onStart = () => {
        if (routine.locked) {
            upgrade("library")
            return
        }
        if (available.length === 0) {
            show({ title: "None of these exercises are available any more.", variant: "error" })
            return
        }
        start.startFromRoutine(routine)
    }

    const onCopy = (saved: boolean) => {
        if (routine.locked) {
            upgrade("library")
            return
        }
        if (copy.isPending || !hasRoom()) return
        copy.mutate(routine.id, {
            onSuccess: (created) => {
                show({ title: saved ? "Saved to your routines" : "Routine duplicated", variant: "success" })
                router.push(`/training/routines/${created.id}`)
            },
            onError: (error) => {
                if (isPlanRefusal(error)) return
                show({ title: getTrainingErrorMessage(error, "Couldn't copy this routine."), variant: "error" })
            },
        })
    }

    const onDelete = () => {
        remove.mutate(routine.id, {
            onSuccess: () => {
                setConfirmDelete(false)
                show({ title: "Routine deleted", variant: "success" })
                router.replace("/training")
            },
            onError: (error) => {
                setConfirmDelete(false)
                show({ title: getTrainingErrorMessage(error, "Couldn't delete this routine."), variant: "error" })
            },
        })
    }

    return (
        <div className={styles.page}>
            <BackHeader title={routine.name} fallback="/training" />

            <div className={styles.body}>
                <header className={styles.header}>
                    <div className={styles.titleRow}>
                        <h1 className={styles.name}>{routine.name}</h1>
                        {mine && (
                            <button
                                type="button"
                                className={styles.moreBtn}
                                aria-label="Routine options"
                                onClick={() => setMenuOpen(true)}
                            >
                                <Icon icon="mdi:dots-horizontal" width={24} height={24} />
                            </button>
                        )}
                    </div>
                    <p className={styles.byline}>
                        {routine.is_official ? (
                            <>
                                <Icon icon="mdi:check-decagram-outline" width={16} height={16} aria-hidden="true" />
                                Goatza routine
                                {routine.locked && <ProBadge size="sm" />}
                            </>
                        ) : (
                            <>
                                Your routine{routine.folder ? ` · ${routine.folder}` : ""}
                            </>
                        )}
                    </p>
                    {routine.description && <p className={styles.description}>{routine.description}</p>}
                    {tags.length > 0 && (
                        <ul className={styles.tags} aria-label="Tags">
                            {tags.map((tag, i) => (
                                <li key={`${tag}-${i}`} className={styles.tag}>
                                    {tag}
                                </li>
                            ))}
                        </ul>
                    )}
                </header>

                <section aria-labelledby="routine-items">
                    <h2 id="routine-items" className={styles.sectionTitle}>
                        {routine.items.length} {routine.items.length === 1 ? "exercise" : "exercises"}
                    </h2>
                    <div className={styles.blocks}>
                        {circuitBlocks(routine.items).map((block, index) =>
                            block.group != null ? (
                                <div key={`c-${index}`} className={styles.circuit}>
                                    <p className={styles.circuitLabel}>
                                        <Icon icon="mdi:sync" width={16} height={16} aria-hidden="true" />
                                        Circuit · {Math.max(...block.items.map((item) => item.sets))} rounds
                                    </p>
                                    <ul className={styles.items}>
                                        {block.items.map((item) => (
                                            <ItemRow key={item.id} item={item} units={units} catalog={catalog} />
                                        ))}
                                    </ul>
                                </div>
                            ) : (
                                <ul key={block.items[0].id} className={styles.items}>
                                    <ItemRow item={block.items[0]} units={units} catalog={catalog} />
                                </ul>
                            )
                        )}
                    </div>
                </section>
            </div>

            <div className={styles.actionBar}>
                {mine ? (
                    <>
                        <Button
                            as="a"
                            href={`/training/routines/${routine.id}/edit`}
                            variant="outline"
                            leftIcon={<Icon icon="mdi:pencil-outline" width={18} height={18} />}
                        >
                            Edit
                        </Button>
                        <Button fullWidth className={styles.grow} onClick={onStart} leftIcon={<Icon icon="mdi:play" width={20} height={20} />}>
                            Start
                        </Button>
                    </>
                ) : (
                    <>
                        <Button
                            variant="outline"
                            fullWidth
                            className={styles.grow}
                            loading={copy.isPending}
                            onClick={() => onCopy(true)}
                            leftIcon={<Icon icon={routine.locked ? "mdi:lock-outline" : "mdi:content-save-outline"} width={18} height={18} />}
                        >
                            Save to my routines
                        </Button>
                        <Button
                            fullWidth
                            className={styles.grow}
                            onClick={onStart}
                            leftIcon={<Icon icon={routine.locked ? "mdi:lock-outline" : "mdi:play"} width={20} height={20} />}
                        >
                            Start
                        </Button>
                    </>
                )}
            </div>

            <OverlayPresence>
                {menuOpen && (
                    <TrainingSheet title={routine.name} onClose={() => setMenuOpen(false)}>
                        {(close) => (
                            <div className={styles.menu}>
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    onClick={() => {
                                        close()
                                        whenHistorySettled(() => onCopy(false))
                                    }}
                                >
                                    <Icon icon="mdi:content-copy" width={20} height={20} aria-hidden="true" />
                                    Duplicate
                                </button>
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    data-tone="danger"
                                    onClick={() => {
                                        close()
                                        whenHistorySettled(() => setConfirmDelete(true))
                                    }}
                                >
                                    <Icon icon="mdi:delete-outline" width={20} height={20} aria-hidden="true" />
                                    Delete
                                </button>
                            </div>
                        )}
                    </TrainingSheet>
                )}
            </OverlayPresence>

            {start.dialog}

            <ConfirmDialog
                open={confirmDelete}
                title="Delete this routine?"
                message="Your logged sessions stay."
                confirmLabel={remove.isPending ? "Deleting…" : "Delete"}
                cancelLabel="Cancel"
                tone="danger"
                onConfirm={onDelete}
                onCancel={() => {
                    if (!remove.isPending) setConfirmDelete(false)
                }}
            />
        </div>
    )
}

function ItemRow({
    item,
    units,
    catalog,
}: {
    item: RoutineEntry
    units: Parameters<typeof formatTarget>[2]
    catalog: Catalog | undefined
}) {
    const { exercise } = item
    const icon = catalog?.categories.find((row) => row.key === exercise.category_key)?.icon || DEFAULT_CATEGORY_ICON
    const body = (
        <>
            <span className={styles.thumb} aria-hidden="true">
                {exercise.thumb_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={exercise.thumb_url} alt="" loading="lazy" decoding="async" width={56} height={56} />
                ) : (
                    <Icon icon={icon} width={24} height={24} />
                )}
            </span>
            <span className={styles.itemText}>
                <span className={styles.itemName}>
                    {exercise.name}
                    {exercise.locked && exercise.available && <ProBadge size="sm" />}
                </span>
                {exercise.available ? (
                    <span className={styles.itemMeta}>
                        {formatTarget(exercise.measure, item, units)}
                        {exercise.per_side ? " · each side" : ""}
                        {item.rest_seconds > 0 ? ` · Rest ${formatDuration(item.rest_seconds)}` : ""}
                    </span>
                ) : (
                    <span className={styles.removed}>Removed</span>
                )}
                {item.notes && <span className={styles.itemNotes}>{item.notes}</span>}
            </span>
        </>
    )
    return (
        <li className={styles.item} data-removed={exercise.available ? undefined : ""}>
            {exercise.available ? (
                <Link href={`/training/exercises/${exercise.id}`} className={styles.itemLink}>
                    {body}
                    <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
                </Link>
            ) : (
                <div className={styles.itemLink}>{body}</div>
            )}
        </li>
    )
}
