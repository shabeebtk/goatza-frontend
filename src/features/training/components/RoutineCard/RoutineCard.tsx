"use client"

import Link from "next/link"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import { useImageFailed } from "@/shared/hooks/useImageFailed"

import type { RoutineItem } from "../../types"
import styles from "./RoutineCard.module.css"

/** "6 exercises · ~25 min". */
export const routineMeta = (routine: Pick<RoutineItem, "exercises_count" | "estimated_minutes">) => {
    const parts = [`${routine.exercises_count} ${routine.exercises_count === 1 ? "exercise" : "exercises"}`]
    if (routine.estimated_minutes > 0) parts.push(`~${routine.estimated_minutes} min`)
    return parts.join(" · ")
}

/** A routine as a card: mine in a list, Goatza's in a rail (`variant="rail"`). */
export default function RoutineCard({
    routine,
    variant = "list",
}: {
    routine: RoutineItem
    variant?: "list" | "rail"
}) {
    // A thumb that fails to load gets the artwork, exactly as a missing one.
    const thumb = useImageFailed(routine.thumb_url)
    return (
        <Link href={`/training/routines/${routine.id}`} className={styles.card} data-variant={variant}>
            <span className={styles.thumb} aria-hidden="true">
                {routine.thumb_url && !thumb.failed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={routine.thumb_url} alt="" loading="lazy" decoding="async" width={64} height={64} {...thumb.imgProps} />
                ) : (
                    // The pitch artwork with the routine's icon on it, in white.
                    // A span: the thumb is inside a link.
                    <DefaultArt variant="tile" seed={routine.id} as="span" className={styles.thumbArt}>
                        <Icon icon={routine.is_official ? "mdi:clipboard-text-outline" : "mdi:format-list-checks"} width={26} height={26} />
                    </DefaultArt>
                )}
            </span>
            <span className={styles.text}>
                <span className={styles.nameRow}>
                    <span className={styles.name}>{routine.name}</span>
                    {routine.locked && <ProBadge size="sm" />}
                </span>
                <span className={styles.meta}>{routineMeta(routine)}</span>
                {routine.preview.length > 0 && (
                    <span className={styles.preview}>{routine.preview.join(", ")}</span>
                )}
            </span>
            {variant === "list" && <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />}
        </Link>
    )
}
