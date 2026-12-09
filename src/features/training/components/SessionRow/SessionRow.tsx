"use client"

import Link from "next/link"
import { Icon } from "@iconify/react"

import type { SessionItem, Units } from "../../types"
import { formatDuration, formatHighlight, formatRelativeDay } from "../../utils/format"
import styles from "./SessionRow.module.css"

/** One session in a list: home's Recent, the history page. */
export default function SessionRow({
    session,
    today,
    units,
}: {
    session: SessionItem
    today: string
    units: Units
}) {
    const highlight = formatHighlight(session.stats.highlight, units)
    const meta = [formatRelativeDay(session.local_date, today), formatDuration(session.duration_seconds)]
    if (highlight) meta.push(highlight)
    return (
        <Link href={`/training/history/${session.id}`} className={styles.row}>
            <span className={styles.icon} aria-hidden="true">
                <Icon icon={session.source === "logged" ? "mdi:notebook-edit-outline" : "mdi:arm-flex"} width={20} height={20} />
            </span>
            <span className={styles.text}>
                <span className={styles.name}>{session.name}</span>
                <span className={styles.meta}>{meta.join(" · ")}</span>
            </span>
            {session.pb_count > 0 && (
                <span className={styles.pb}>
                    <Icon icon="mdi:trophy-outline" width={14} height={14} aria-hidden="true" />
                    {session.pb_count} {session.pb_count === 1 ? "best" : "bests"}
                </span>
            )}
            <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
        </Link>
    )
}
