"use client"

/**
 * /admin/inbox: the admin connector's media inbox. Staff upload photos and
 * videos here; Claude reads them through the connector and attaching one to a
 * trial or an exercise copies it into that thing's own folder. Unused items
 * are removed after 7 days.
 *
 * Not linked anywhere. The server answers everyone who may not use it with a
 * plain 404, and so does this page: the app's normal not-found, and nothing
 * on screen names the inbox until the first read has come back.
 *
 * Uploads reuse the shared media pipeline with type "admin_inbox"
 * (services/inboxUpload.ts, hooks/useInboxUploads.ts).
 */

import { Icon } from "@iconify/react"
import { notFound } from "next/navigation"
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react"

import MediaLightbox from "@/shared/components/ImageLightbox/MediaLightbox"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { getApiErrorMessage } from "@/shared/services/apiError"

import { useDeleteInboxItem, useInboxList } from "../../hooks/useAdminInbox"
import { useInboxUploads } from "../../hooks/useInboxUploads"
import { isInboxNotFound } from "../../services/adminInbox.api"
import { INBOX_STATUS_LABELS, INBOX_STATUSES, isVideoItem, type InboxItem, type InboxStatus } from "../../types"
import InboxCard, { InboxCardSkeleton } from "../InboxCard/InboxCard"
import UploadList from "../UploadList/UploadList"
import styles from "./AdminInboxPage.module.css"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

export const INBOX_TITLE = "Media inbox"
export const INBOX_SUBLINE = "Photos and videos for Claude to use. Unused items are removed after 7 days."
export const INBOX_TIP = "In Claude: “Create trials from my inbox”"
export const EMPTY_INBOX = "Nothing here yet. Add photos or videos, then ask Claude to use them."

const EMPTY_FILTERED: Record<Exclude<InboxStatus, "unused">, string> = {
    used: "Nothing has been used yet.",
    all: EMPTY_INBOX,
}

const SKELETON_COUNT = 4

export default function AdminInboxPage() {
    const [status, setStatus] = useState<InboxStatus>("unused")
    const list = useInboxList(status)
    const uploads = useInboxUploads()
    const remove = useDeleteInboxItem()
    const toast = useToast()
    const fileInput = useRef<HTMLInputElement>(null)
    const [viewerIndex, setViewerIndex] = useState<number | null>(null)
    const [deleting, setDeleting] = useState<InboxItem | null>(null)
    // Nothing names the page until the server has said it's there.
    const [confirmed, setConfirmed] = useState(false)
    const now = useMinuteClock()

    if (list.isSuccess && !confirmed) setConfirmed(true)

    const items = list.data
    const media = useMemo(
        () =>
            (items ?? []).map((item) => ({
                id: item.id,
                media_type: isVideoItem(item) ? ("video" as const) : ("image" as const),
                file_url: item.url,
                thumbnail_url: item.thumbnail_url,
                duration: item.duration,
            })),
        [items]
    )

    if (list.isError && isInboxNotFound(list.error)) {
        notFound()
        return null
    }

    if (!confirmed) {
        if (list.isError) {
            return (
                <div className={styles.page}>
                    <Retry message="Couldn't load this page." onRetry={() => void list.refetch()} />
                </div>
            )
        }
        return (
            <div className={styles.page} aria-busy="true">
                <SkeletonGrid />
            </div>
        )
    }

    const pick = (event: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files ?? [])
        // The same file can be picked again after a failure.
        event.target.value = ""
        uploads.addFiles(files)
    }

    const confirmDelete = () => {
        const item = deleting
        setDeleting(null)
        if (!item) return
        remove.mutate(item.id, {
            onSuccess: () => toast.show({ title: "Deleted", variant: "success", position: "top-center", duration: 2000 }),
            onError: (err) =>
                toast.show({
                    title: "Couldn't delete it",
                    message: getApiErrorMessage(err, "Try again."),
                    variant: "error",
                    position: "top-center",
                }),
        })
    }

    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <div className={styles.headText}>
                    <h1 className={styles.title}>{INBOX_TITLE}</h1>
                    <p className={styles.subline}>{INBOX_SUBLINE}</p>
                    <p className={styles.tip}>
                        <Icon icon="mdi:creation-outline" width={16} height={16} aria-hidden="true" />
                        <span>{INBOX_TIP}</span>
                    </p>
                </div>
                <button type="button" className={styles.addBtn} onClick={() => fileInput.current?.click()}>
                    <Icon icon="mdi:plus" width={20} height={20} aria-hidden="true" />
                    Add photos or videos
                </button>
                <input
                    ref={fileInput}
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    hidden
                    onChange={pick}
                    data-testid="inbox-file-input"
                />
            </header>

            <UploadList
                rows={uploads.rows}
                onRetry={uploads.retry}
                onDismiss={uploads.dismiss}
                onClearDone={uploads.clearDone}
            />

            <div className={styles.filters} role="group" aria-label="Show">
                {INBOX_STATUSES.map((value) => (
                    <button
                        key={value}
                        type="button"
                        className={styles.segment}
                        aria-pressed={status === value}
                        onClick={() => {
                            setStatus(value)
                            setViewerIndex(null)
                        }}
                    >
                        {INBOX_STATUS_LABELS[value]}
                    </button>
                ))}
            </div>

            {!items ? (
                list.isError ? (
                    <Retry message="Couldn't load the inbox." onRetry={() => void list.refetch()} />
                ) : (
                    <div aria-busy="true">
                        <SkeletonGrid />
                    </div>
                )
            ) : items.length === 0 ? (
                <div className={styles.empty}>
                    <span className={styles.emptyIcon} aria-hidden="true">
                        <Icon icon="mdi:tray-arrow-down" width={28} height={28} />
                    </span>
                    <p>{status === "unused" ? EMPTY_INBOX : EMPTY_FILTERED[status]}</p>
                </div>
            ) : (
                <ul className={styles.grid} aria-label={`${INBOX_STATUS_LABELS[status]} items`}>
                    {items.map((item, index) => (
                        <li key={item.id}>
                            <InboxCard
                                item={item}
                                now={now}
                                onOpen={() => setViewerIndex(index)}
                                onDelete={() => setDeleting(item)}
                            />
                        </li>
                    ))}
                </ul>
            )}

            <OverlayPresence>
                {viewerIndex !== null && media.length > 0 && (
                    <MediaLightbox
                        media={media}
                        startIndex={Math.min(viewerIndex, media.length - 1)}
                        onClose={() => setViewerIndex(null)}
                        label="Inbox media"
                    />
                )}
            </OverlayPresence>

            <ConfirmDialog
                open={deleting !== null}
                title="Delete this item?"
                message="It's removed from the inbox and from storage. This can't be undone."
                confirmLabel="Delete"
                cancelLabel="Cancel"
                tone="danger"
                onConfirm={confirmDelete}
                onCancel={() => setDeleting(null)}
            />
        </div>
    )
}

function SkeletonGrid() {
    return (
        <div className={styles.grid} aria-hidden="true">
            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
                <InboxCardSkeleton key={index} />
            ))}
        </div>
    )
}

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
    return (
        <div className={styles.retry} role="status">
            <Icon icon="mdi:cloud-off-outline" width={28} height={28} aria-hidden="true" />
            <p>{message}</p>
            <button type="button" className={styles.retryBtn} onClick={onRetry}>
                Try again
            </button>
        </div>
    )
}

/** One clock for every card's "2h ago", moved on once a minute. */
function useMinuteClock(): number {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 60_000)
        return () => window.clearInterval(timer)
    }, [])
    return now
}
