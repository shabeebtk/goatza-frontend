"use client"

/**
 * One inbox item: the thumbnail (a video carries a play icon and its
 * duration), the short id Claude is told about with a copy button, the note
 * (inline, ≤ 200, saved on blur or Enter), when it was uploaded, and what it
 * is: "Unused", or "Used for {label}" linking to the thing that used it.
 * Delete only while unused.
 */

import { Icon } from "@iconify/react"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { getApiErrorMessage } from "@/shared/services/apiError"

import { formatDuration, timeAgo, usedForText } from "../../format"
import { useUpdateInboxNote } from "../../hooks/useAdminInbox"
import { isUsedItem, isVideoItem, NOTE_MAX_LENGTH, type InboxItem } from "../../types"
import styles from "./InboxCard.module.css"

type Props = {
    item: InboxItem
    onOpen: () => void
    onDelete: () => void
    /** For "2h ago"; the page passes one clock so every card agrees. */
    now?: number
}

export default function InboxCard({ item, onOpen, onDelete, now }: Props) {
    const toast = useToast()
    const video = isVideoItem(item)
    const used = isUsedItem(item)
    const duration = video ? formatDuration(item.duration) : ""
    const label = item.short_id || item.id.slice(0, 8)
    const thumb = item.thumbnail_url || (video ? null : item.url)

    const copyId = async () => {
        try {
            await navigator.clipboard.writeText(label)
            toast.show({ title: "Copied", variant: "success", position: "top-center", duration: 2000 })
        } catch {
            toast.show({ title: "Couldn't copy", message: `The id is ${label}.`, variant: "warning", position: "top-center" })
        }
    }

    return (
        <article className={styles.card} aria-label={`${video ? "Video" : "Photo"} ${label}`}>
            <button
                type="button"
                className={styles.thumb}
                onClick={onOpen}
                aria-label={video ? `Play video ${label}` : `View photo ${label}`}
            >
                {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a 640px object, shown as uploaded
                    <img src={thumb} alt="" loading="lazy" decoding="async" className={styles.thumbImg} />
                ) : (
                    <span className={styles.thumbEmpty} aria-hidden="true">
                        <Icon icon="mdi:filmstrip" width={28} height={28} />
                    </span>
                )}
                {video && (
                    <span className={styles.videoBadge} data-testid="video-badge">
                        <Icon icon="mdi:play" width={16} height={16} aria-hidden="true" />
                        <span className="sr-only">Video</span>
                        {duration && <span>{duration}</span>}
                    </span>
                )}
            </button>

            <div className={styles.body}>
                <div className={styles.idRow}>
                    <code className={styles.shortId}>{label}</code>
                    <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => void copyId()}
                        aria-label={`Copy id ${label}`}
                    >
                        <Icon icon="mdi:content-copy" width={18} height={18} aria-hidden="true" />
                    </button>
                </div>

                <NoteField item={item} label={label} />

                <p className={styles.meta}>
                    <Icon icon="mdi:clock-outline" width={14} height={14} aria-hidden="true" />
                    <time dateTime={item.created_at ?? undefined}>{timeAgo(item.created_at, now)}</time>
                </p>

                <div className={styles.footer}>
                    {used ? (
                        item.used_for?.url ? (
                            <a href={item.used_for.url} className={styles.used}>
                                <Icon icon="mdi:check-circle" width={16} height={16} aria-hidden="true" />
                                <span className={styles.usedText}>{usedForText(item.used_for.label)}</span>
                            </a>
                        ) : (
                            <span className={styles.used}>
                                <Icon icon="mdi:check-circle" width={16} height={16} aria-hidden="true" />
                                <span className={styles.usedText}>{usedForText(item.used_for?.label)}</span>
                            </span>
                        )
                    ) : (
                        <span className={styles.unused}>
                            <Icon icon="mdi:circle-outline" width={14} height={14} aria-hidden="true" />
                            Unused
                        </span>
                    )}
                    {!used && (
                        <button
                            type="button"
                            className={`${styles.iconBtn} ${styles.deleteBtn}`}
                            onClick={onDelete}
                            aria-label={`Delete ${label}`}
                        >
                            <Icon icon="mdi:trash-can-outline" width={20} height={20} aria-hidden="true" />
                        </button>
                    )}
                </div>
            </div>
        </article>
    )
}

/** The card's shape while the list loads. */
export function InboxCardSkeleton() {
    return (
        <div className={styles.skeleton} data-testid="inbox-card-skeleton">
            <div className={styles.skeletonThumb} />
            <div className={styles.skeletonLine} />
            <div className={styles.skeletonLine} />
        </div>
    )
}

type NoteState = "idle" | "saving" | "saved" | "error"

/** The note, edited in place: saved on blur or Enter, Escape puts it back. */
function NoteField({ item, label }: { item: InboxItem; label: string }) {
    const update = useUpdateInboxNote()
    const [draft, setDraft] = useState(item.note)
    const [state, setState] = useState<NoteState>("idle")
    const [error, setError] = useState<string | null>(null)
    const [editing, setEditing] = useState(false)
    const [serverNote, setServerNote] = useState(item.note)
    const skipSave = useRef(false)
    const inFlight = useRef(false)
    const inputId = `inbox-note-${item.id}`
    const statusId = `${inputId}-status`

    // Follow the server's note while the field isn't being edited.
    if (item.note !== serverNote) {
        setServerNote(item.note)
        if (!editing && state !== "error") setDraft(item.note)
    }

    useEffect(() => {
        if (state !== "saved") return
        const timer = window.setTimeout(() => setState("idle"), 2500)
        return () => window.clearTimeout(timer)
    }, [state])

    const save = () => {
        const note = draft.trim()
        if (inFlight.current) return
        if (note === item.note.trim() && state !== "error") return
        inFlight.current = true
        setState("saving")
        setError(null)
        update.mutate(
            { id: item.id, note },
            {
                onSettled: () => {
                    inFlight.current = false
                },
                onSuccess: (saved) => {
                    setDraft(saved.note)
                    setState("saved")
                },
                onError: (err) => {
                    setError(getApiErrorMessage(err, "Couldn't save the note."))
                    setState("error")
                },
            }
        )
    }

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") {
            event.preventDefault()
            event.currentTarget.blur()
        } else if (event.key === "Escape") {
            skipSave.current = true
            setDraft(item.note)
            setState("idle")
            setError(null)
            event.currentTarget.blur()
        }
    }

    return (
        <div className={styles.note}>
            <label htmlFor={inputId} className="sr-only">
                Note for {label}
            </label>
            <input
                id={inputId}
                type="text"
                className={styles.noteInput}
                value={draft}
                maxLength={NOTE_MAX_LENGTH}
                placeholder="Add a note"
                enterKeyHint="done"
                aria-describedby={statusId}
                aria-invalid={state === "error" || undefined}
                onFocus={() => setEditing(true)}
                onChange={(event) => setDraft(event.target.value.slice(0, NOTE_MAX_LENGTH))}
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setEditing(false)
                    if (skipSave.current) {
                        skipSave.current = false
                        return
                    }
                    save()
                }}
            />
            <p id={statusId} className={styles.noteStatus}>
                <span role="status" className={styles.saved}>
                    {state === "saving" && "Saving…"}
                    {state === "saved" && (
                        <>
                            <Icon icon="mdi:check" width={14} height={14} aria-hidden="true" />
                            Saved
                        </>
                    )}
                </span>
                {state === "error" && (
                    <span className={styles.noteError} role="alert">
                        <Icon icon="mdi:alert-circle-outline" width={14} height={14} aria-hidden="true" />
                        {error}
                    </span>
                )}
            </p>
        </div>
    )
}
