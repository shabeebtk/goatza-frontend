"use client"

import Link from "next/link"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"

import type { Catalog, ExerciseItem, Units } from "../../types"
import { DEFAULT_CATEGORY_ICON, levelLabel, measureLabel } from "../../utils/catalogLabels"
import { formatPbValue } from "../../utils/format"
import styles from "./ExerciseRow.module.css"

/** The row's lines, shared with the picker (which is a button, not a link). */
export function ExerciseRowBody({
    exercise,
    catalog,
    units,
}: {
    exercise: ExerciseItem
    catalog: Catalog | undefined
    units: Units
}) {
    const sub = [exercise.category.name, exercise.level ? levelLabel(catalog, exercise.level) : null]
        .filter(Boolean)
        .join(" · ")
    const measure = measureLabel(catalog, exercise.measure) + (exercise.per_side ? " · Per side" : "")
    return (
        <>
            <span className={styles.thumb} data-locked={exercise.locked ? "" : undefined} aria-hidden="true">
                {exercise.thumb_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={exercise.thumb_url} alt="" loading="lazy" decoding="async" width={64} height={64} />
                ) : (
                    <Icon icon={exercise.category.icon || DEFAULT_CATEGORY_ICON} width={28} height={28} />
                )}
                {exercise.locked && (
                    <span className={styles.lock}>
                        <Icon icon="mdi:lock" width={16} height={16} />
                    </span>
                )}
            </span>
            <span className={styles.text}>
                <span className={styles.nameRow}>
                    <span className={styles.name}>{exercise.name}</span>
                    {exercise.locked && <ProBadge size="sm" />}
                </span>
                {sub && <span className={styles.sub}>{sub}</span>}
                <span className={styles.measureRow}>
                    <span className={styles.measure}>{measure}</span>
                    {exercise.pb && (
                        <span className={styles.pb}>
                            <Icon icon="mdi:trophy-outline" width={12} height={12} aria-hidden="true" />
                            {formatPbValue(exercise.pb, units)}
                        </span>
                    )}
                </span>
            </span>
        </>
    )
}

export default function ExerciseRow(props: {
    exercise: ExerciseItem
    catalog: Catalog | undefined
    units: Units
}) {
    return (
        <Link href={`/training/exercises/${props.exercise.id}`} className={styles.row}>
            <ExerciseRowBody {...props} />
            <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
        </Link>
    )
}

export { styles as exerciseRowStyles }
