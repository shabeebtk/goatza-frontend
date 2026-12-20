"use client"

/**
 * "1 match waiting to send", at the top of the diary: the matches saved on this
 * phone with no connection, so the player can see nothing was lost. One the
 * server refused gets its own row with the reason, and a way to fix or drop it.
 */

import { useState } from "react"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"

import { formatMatchDay } from "../../matchDates"
import { opponentHeading } from "../../matchDiaryMeta"
import {
    useMatchOutboxStore,
    useMyMatchOutbox,
    type MatchOutboxItem,
} from "../../store/matchOutbox.store"
import { flushMatchOutbox } from "../../store/matchOutboxSync"
import styles from "./PendingMatchesBar.module.css"

export default function PendingMatchesBar({
    onFix,
}: {
    /** Put a refused match back in the form. */
    onFix: (item: MatchOutboxItem) => void
}) {
    const qc = useQueryClient()
    const { pending, failed } = useMyMatchOutbox()
    const remove = useMatchOutboxStore((s) => s.remove)
    const [sending, setSending] = useState(false)
    const [dropping, setDropping] = useState<MatchOutboxItem | null>(null)

    const sendNow = async () => {
        setSending(true)
        try {
            await flushMatchOutbox(qc, { force: true })
        } finally {
            setSending(false)
        }
    }

    return (
        <>
            {pending.length > 0 && (
                <div className={styles.bar} role="status">
                    <Icon icon="mdi:cloud-upload-outline" width={18} height={18} aria-hidden="true" />
                    <span className={styles.text}>
                        {pending.length === 1
                            ? "1 match waiting to send"
                            : `${pending.length} matches waiting to send`}
                    </span>
                    <button
                        type="button"
                        className={styles.action}
                        onClick={() => void sendNow()}
                        disabled={sending}
                    >
                        {sending ? "Sending…" : "Send now"}
                    </button>
                </div>
            )}

            {failed.map((item) => (
                <div key={item.id} className={`${styles.bar} ${styles.failed}`} role="alert">
                    <Icon icon="mdi:alert-circle-outline" width={18} height={18} aria-hidden="true" />
                    <span className={styles.text}>
                        <strong>
                            {opponentHeading(item.form.opponent_name)}, {formatMatchDay(item.form.date)}
                        </strong>{" "}
                        wasn&apos;t saved. {item.error}
                    </span>
                    <span className={styles.actions}>
                        <button type="button" className={styles.action} onClick={() => onFix(item)}>
                            Fix it
                        </button>
                        <button
                            type="button"
                            className={styles.quiet}
                            onClick={() => setDropping(item)}
                        >
                            Discard
                        </button>
                    </span>
                </div>
            ))}

            <ConfirmDialog
                open={dropping !== null}
                title="Discard this match?"
                message="It's only on this phone. You'll lose what you logged."
                confirmLabel="Discard"
                cancelLabel="Keep it"
                tone="danger"
                onConfirm={() => {
                    if (dropping) remove(dropping.id)
                    setDropping(null)
                }}
                onCancel={() => setDropping(null)}
            />
        </>
    )
}
