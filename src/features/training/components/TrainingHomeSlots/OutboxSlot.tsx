"use client"

/**
 * Sessions saved on this phone that the server hasn't got yet: "{n} sessions
 * waiting to sync" with Sync now, and "{n} sessions couldn't be saved", which
 * opens a sheet with each one's reason, [Try again] and [Discard].
 */

import { useState } from "react"
import { Icon } from "@iconify/react"
import { useQueryClient } from "@tanstack/react-query"

import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useMyOutbox, useOutboxStore, type OutboxItem } from "../../store/outbox.store"
import { flushOutbox } from "../../store/outboxSync"
import { countOf, formatRelativeDay } from "../../utils/format"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./TrainingHomeSlots.module.css"

export default function OutboxSlot() {
    const qc = useQueryClient()
    const { show } = useToast()
    const { today } = useTrainingUnits()
    const { pending, failed } = useMyOutbox()
    const [syncing, setSyncing] = useState(false)
    const [sheetOpen, setSheetOpen] = useState(false)
    const [discarding, setDiscarding] = useState<OutboxItem | null>(null)

    if (pending.length === 0 && failed.length === 0) return null

    const syncNow = async () => {
        if (syncing) return
        setSyncing(true)
        try {
            const saved = await flushOutbox(qc, { force: true })
            if (saved > 0) show({ title: saved === 1 ? "Session synced" : `${saved} sessions synced`, variant: "success" })
            else show({ title: "Still waiting. It will sync automatically.", variant: "info" })
        } finally {
            setSyncing(false)
        }
    }

    const retry = async (item: OutboxItem) => {
        useOutboxStore.getState().retry(item.clientId)
        const saved = await flushOutbox(qc, { force: true })
        if (saved > 0) show({ title: "Session synced", variant: "success" })
    }

    return (
        <div className={styles.outbox}>
            {pending.length > 0 && (
                <div className={styles.outboxRow} role="status">
                    <Icon icon="mdi:cloud-upload-outline" width={22} height={22} aria-hidden="true" />
                    <p className={styles.outboxText}>
                        {countOf(pending.length, "session")} waiting to sync
                    </p>
                    <button type="button" className={styles.outboxBtn} onClick={() => void syncNow()} disabled={syncing}>
                        {syncing ? "Syncing…" : "Sync now"}
                    </button>
                </div>
            )}
            {failed.length > 0 && (
                <button type="button" className={styles.outboxRow} data-tone="error" onClick={() => setSheetOpen(true)}>
                    <Icon icon="mdi:alert-circle-outline" width={22} height={22} aria-hidden="true" />
                    <span className={styles.outboxText}>
                        {countOf(failed.length, "session")} couldn&apos;t be saved
                    </span>
                    <Icon icon="mdi:chevron-right" width={20} height={20} aria-hidden="true" />
                </button>
            )}

            <OverlayPresence>
                {sheetOpen && (
                    <TrainingSheet title="Couldn't be saved" onClose={() => setSheetOpen(false)}>
                        {() => (
                            <ul className={styles.failedList}>
                                {failed.length === 0 && <li className={styles.muted}>Nothing left here.</li>}
                                {failed.map((item) => (
                                    <li key={item.clientId} className={styles.failedRow}>
                                        <div>
                                            <p className={styles.failedName}>{item.payload.name}</p>
                                            <p className={styles.muted}>{formatRelativeDay(item.payload.local_date, today)}</p>
                                            {item.error && <p className={styles.failedError}>{item.error}</p>}
                                        </div>
                                        <div className={styles.failedActions}>
                                            <button type="button" className={styles.outboxBtn} onClick={() => void retry(item)}>
                                                Try again
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.outboxBtn}
                                                data-tone="danger"
                                                onClick={() => setDiscarding(item)}
                                            >
                                                Discard
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </TrainingSheet>
                )}
            </OverlayPresence>

            <ConfirmDialog
                open={discarding !== null}
                title="Discard this session?"
                message="It was never saved, and it will be gone from this phone."
                confirmLabel="Discard"
                cancelLabel="Keep it"
                tone="danger"
                onConfirm={() => {
                    if (discarding) useOutboxStore.getState().remove(discarding.clientId)
                    setDiscarding(null)
                }}
                onCancel={() => setDiscarding(null)}
            />
        </div>
    )
}
