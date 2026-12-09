"use client"

/**
 * The upload rows: one per picked file, with its name, a bar, and how it
 * ended. A failure offers Retry (and Dismiss); a file the browser couldn't
 * prepare says so and offers Dismiss. Every state is words and an icon,
 * never colour alone.
 */

import { Icon } from "@iconify/react"

import type { UploadRow, UploadRowStatus } from "../../hooks/useInboxUploads"
import styles from "./UploadList.module.css"

type Props = {
    rows: UploadRow[]
    onRetry: (id: string) => void
    onDismiss: (id: string) => void
    onClearDone: () => void
}

const STATUS_WORDS: Record<UploadRowStatus, string> = {
    waiting: "Waiting…",
    preparing: "Preparing…",
    uploading: "Uploading",
    saving: "Adding to the inbox…",
    done: "Done",
    failed: "Failed",
    unpreparable: "Can't be prepared",
}

const STATUS_ICON: Partial<Record<UploadRowStatus, string>> = {
    done: "mdi:check-circle",
    failed: "mdi:alert-circle",
    unpreparable: "mdi:file-cancel-outline",
}

export default function UploadList({ rows, onRetry, onDismiss, onClearDone }: Props) {
    if (rows.length === 0) return null
    const anyDone = rows.some((row) => row.status === "done")
    const running = rows.filter((row) => !["done", "failed", "unpreparable"].includes(row.status)).length

    return (
        <section className={styles.section} aria-labelledby="inbox-uploads-title">
            <div className={styles.head}>
                <h2 id="inbox-uploads-title" className={styles.title}>
                    Uploads
                    {running > 0 && <span className={styles.count}> · {running} in progress</span>}
                </h2>
                {anyDone && (
                    <button type="button" className={styles.textBtn} onClick={onClearDone}>
                        Clear done
                    </button>
                )}
            </div>
            <ul className={styles.list}>
                {rows.map((row) => (
                    <UploadRowView key={row.id} row={row} onRetry={onRetry} onDismiss={onDismiss} />
                ))}
            </ul>
        </section>
    )
}

function UploadRowView({
    row,
    onRetry,
    onDismiss,
}: {
    row: UploadRow
    onRetry: (id: string) => void
    onDismiss: (id: string) => void
}) {
    const percent = Math.round(row.progress * 100)
    const ended = row.status === "done" || row.status === "failed" || row.status === "unpreparable"
    const words =
        row.retryLabel ?? (row.status === "uploading" ? `${STATUS_WORDS.uploading} ${percent}%` : STATUS_WORDS[row.status])
    const icon = STATUS_ICON[row.status] ?? (row.kind === "video" ? "mdi:video-outline" : "mdi:image-outline")

    return (
        <li className={styles.row} data-status={row.status} aria-label={row.name}>
            <span className={styles.icon} aria-hidden="true">
                <Icon icon={icon} width={20} height={20} />
            </span>
            <div className={styles.main}>
                <div className={styles.line}>
                    <span className={styles.name} title={row.name}>
                        {row.name}
                    </span>
                    <span className={styles.state}>{words}</span>
                </div>
                {!ended && (
                    <div
                        className={styles.bar}
                        role="progressbar"
                        aria-label={`Uploading ${row.name}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent}
                    >
                        <span className={styles.fill} style={{ width: `${Math.max(2, percent)}%` }} />
                    </div>
                )}
                {row.message && (
                    <p className={styles.message} role={row.status === "done" ? undefined : "alert"}>
                        {row.message}
                    </p>
                )}
                {(row.status === "failed" || row.status === "unpreparable") && (
                    <div className={styles.actions}>
                        {row.status === "failed" && (
                            <button type="button" className={styles.retryBtn} onClick={() => onRetry(row.id)}>
                                <Icon icon="mdi:refresh" width={18} height={18} aria-hidden="true" />
                                Retry
                            </button>
                        )}
                        <button
                            type="button"
                            className={styles.textBtn}
                            onClick={() => onDismiss(row.id)}
                            aria-label={`Dismiss ${row.name}`}
                        >
                            Dismiss
                        </button>
                    </div>
                )}
            </div>
        </li>
    )
}
