"use client"

/**
 * A training program as a card: a row in /training/programs (`variant="list"`)
 * or a tile in the home's Programs rail (`variant="rail"`). Its thumb, name,
 * level, "4 weeks · 3 days a week · ~25 min", what it needs (equipment
 * icons), a Pro badge while locked, and the player's place in it: "In
 * progress" with a bar and "5 of 12 days", or "Completed".
 *
 * `ProgramBar` is the one progress bar: this card, the program page, the
 * home's "Your program" card and the done screen.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import DefaultArt from "@/shared/components/ui/DefaultArt/DefaultArt"
import { useImageFailed } from "@/shared/hooks/useImageFailed"

import type { Catalog, ProgramItem } from "../../types"
import { equipmentLabel, levelLabel } from "../../utils/catalogLabels"
import { programMetaLine, programProgressLabel, programProgressValue, programStatus } from "../../utils/programs"
import styles from "./ProgramCard.module.css"

const MAX_EQUIPMENT_ICONS = 4

export function ProgramBar({
    value,
    label,
    size = "md",
}: {
    /** 0–1. */
    value: number
    /** What a screen reader hears: "5 of 12 days". */
    label: string
    size?: "sm" | "md"
}) {
    const percent = Math.round(Math.min(1, Math.max(0, value)) * 100)
    return (
        <span
            className={styles.bar}
            data-size={size}
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
        >
            <span className={styles.barFill} style={{ width: `${percent}%` }} />
        </span>
    )
}

export default function ProgramCard({
    program,
    catalog,
    variant = "list",
}: {
    program: ProgramItem
    catalog: Catalog | undefined
    variant?: "list" | "rail"
}) {
    const status = programStatus(program)
    const enrollment = program.enrollment
    const equipment = program.equipment.map((key) => ({
        key,
        name: equipmentLabel(catalog, key),
        icon: catalog?.equipment.find((row) => row.key === key)?.icon || "",
    }))
    const withIcons = equipment.filter((row) => row.icon).slice(0, MAX_EQUIPMENT_ICONS)
    // A thumb that fails to load gets the artwork, exactly as a missing one.
    const thumb = useImageFailed(program.thumb_url)

    return (
        <Link href={`/training/programs/${program.id}`} className={styles.card} data-variant={variant}>
            <span className={styles.thumb} aria-hidden="true">
                {program.thumb_url && !thumb.failed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={program.thumb_url} alt="" loading="lazy" decoding="async" width={64} height={64} {...thumb.imgProps} />
                ) : (
                    // The pitch artwork with the program's icon on it, in white.
                    // A span: the thumb is inside a link.
                    <DefaultArt variant="tile" seed={program.id} as="span" className={styles.thumbArt}>
                        <Icon icon="mdi:calendar-check-outline" width={26} height={26} />
                    </DefaultArt>
                )}
            </span>
            <span className={styles.text}>
                <span className={styles.nameRow}>
                    <span className={styles.name}>{program.name}</span>
                    {program.locked && <ProBadge size="sm" />}
                </span>
                {program.level && <span className={styles.level}>{levelLabel(catalog, program.level)}</span>}
                <span className={styles.meta}>{programMetaLine(program)}</span>
                {equipment.length > 0 && (
                    <span className={styles.equipment}>
                        {withIcons.map((row) => (
                            <Icon key={row.key} icon={row.icon} width={16} height={16} aria-hidden="true" />
                        ))}
                        <span className="sr-only">Needs {equipment.map((row) => row.name).join(", ")}</span>
                    </span>
                )}
                {status === "active" && enrollment && (
                    <span className={styles.progress}>
                        <span className={styles.statusTag} data-status="active">
                            In progress
                        </span>
                        <ProgramBar
                            value={programProgressValue(enrollment)}
                            label={programProgressLabel(enrollment.done_days, enrollment.total_days)}
                            size="sm"
                        />
                        <span className={styles.progressLabel}>
                            {programProgressLabel(enrollment.done_days, enrollment.total_days)}
                        </span>
                    </span>
                )}
                {status === "completed" && (
                    <span className={styles.statusTag} data-status="completed">
                        <Icon icon="mdi:check" width={14} height={14} aria-hidden="true" />
                        Completed
                    </span>
                )}
            </span>
            {variant === "list" && (
                <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
            )}
        </Link>
    )
}
