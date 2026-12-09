"use client"

/**
 * "Share your session": pick a card design and a format, see the image, then
 * Share (to the OS share sheet, where the browser can hand it a file) or Save
 * image (always). Opened from the done screen (only once the session has
 * reached the server, since the card is read from it) and from the session page.
 *
 * - A Pro design carries the ProBadge unless the catalog's `pro.card_designs`
 *   says this person has them. Tapping a locked one opens the upgrade sheet and
 *   changes nothing, fetches nothing. The card route is the real rule: it
 *   draws classic for a design the API does not allow.
 * - The preview is fetched 400 ms after the last change, with the person's
 *   bearer token (sessionCardImage.ts), and shown as an object URL. Each new
 *   one revokes the one before; closing revokes them all.
 * - A cancelled share (AbortError) says nothing.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { Button } from "@/shared/components/ui"
import { useToast } from "@/shared/components/ui/Toast/Toast"

import { useTrainingCatalog } from "../../hooks/useTraining"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import { CARD_DESIGNS, type CardDesign, type SessionCardFormat } from "../../utils/SessionCard"
import { fetchSessionCardBlob, sessionCardFileName } from "../../utils/sessionCardImage"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./TrainingShareSheet.module.css"

export const PREVIEW_DEBOUNCE_MS = 400

const FALLBACK_DESIGNS: { key: CardDesign; label: string; pro: boolean }[] = [
    { key: "classic", label: "Classic", pro: false },
    { key: "pitch", label: "Pitch", pro: true },
    { key: "bold", label: "Bold", pro: true },
    { key: "minimal", label: "Minimal", pro: true },
]

const FORMATS: { key: SessionCardFormat; label: string }[] = [
    { key: "story", label: "Story" },
    { key: "post", label: "Post" },
]

const subscribeToNothing = () => () => {}

/** Whether this browser can hand a PNG to the OS share sheet. */
export function detectFileShare(): boolean {
    if (typeof navigator === "undefined") return false
    if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false
    try {
        return navigator.canShare({ files: [new File([new Uint8Array(1)], "card.png", { type: "image/png" })] })
    } catch {
        return false
    }
}

const isAbort = (error: unknown) => (error as { name?: string } | null)?.name === "AbortError"

type Preview = { key: string; url: string; blob: Blob } | { key: string; failed: true }

export default function TrainingShareSheet({
    sessionId,
    localDate,
    onClose,
}: {
    sessionId: string
    localDate: string
    onClose: () => void
}) {
    const { show } = useToast()
    const upgrade = useTrainingUpgrade()
    const { data: catalog } = useTrainingCatalog()
    const canShareFiles = useSyncExternalStore(subscribeToNothing, detectFileShare, () => false)

    const [design, setDesign] = useState<CardDesign>("classic")
    const [format, setFormat] = useState<SessionCardFormat>("post")
    const [attempt, setAttempt] = useState(0)
    const [preview, setPreview] = useState<Preview | null>(null)
    const [busy, setBusy] = useState<"share" | "save" | null>(null)

    const key = `${design}:${format}:${attempt}`
    const shownUrl = useRef<string | null>(null)
    const allUrls = useRef<Set<string>>(new Set())

    const designs = (() => {
        const fromCatalog = (catalog?.card_designs ?? []).filter((row): row is typeof row & { key: CardDesign } =>
            (CARD_DESIGNS as readonly string[]).includes(row.key)
        )
        return fromCatalog.length ? fromCatalog : FALLBACK_DESIGNS
    })()
    const hasProDesigns = catalog?.pro.card_designs ?? false

    useEffect(() => {
        const controller = new AbortController()
        const timer = setTimeout(() => {
            fetchSessionCardBlob(sessionId, design, format, controller.signal)
                .then((blob) => {
                    if (controller.signal.aborted) return
                    const url = URL.createObjectURL(blob)
                    allUrls.current.add(url)
                    const previous = shownUrl.current
                    shownUrl.current = url
                    setPreview({ key, url, blob })
                    if (previous) {
                        URL.revokeObjectURL(previous)
                        allUrls.current.delete(previous)
                    }
                })
                .catch((error) => {
                    if (controller.signal.aborted || isAbort(error)) return
                    setPreview({ key, failed: true })
                })
        }, PREVIEW_DEBOUNCE_MS)
        return () => {
            clearTimeout(timer)
            controller.abort()
        }
    }, [sessionId, design, format, key])

    // Every URL this sheet made goes with it.
    useEffect(() => {
        const urls = allUrls.current
        return () => {
            for (const url of urls) URL.revokeObjectURL(url)
            urls.clear()
        }
    }, [])

    const current = preview && preview.key === key ? preview : null
    const failed = Boolean(current && "failed" in current)
    const ready = current && "blob" in current ? current : null
    // The last image stays on screen (dimmed) while the next one loads.
    const shown = preview && "url" in preview ? preview : null

    const pickDesign = (row: { key: CardDesign; pro: boolean }) => {
        if (row.pro && !hasProDesigns) {
            upgrade("cards")
            return
        }
        setDesign(row.key)
    }

    const currentBlob = async (): Promise<Blob> => ready?.blob ?? fetchSessionCardBlob(sessionId, design, format)

    const share = async () => {
        if (busy) return
        setBusy("share")
        try {
            const blob = await currentBlob()
            const file = new File([blob], sessionCardFileName(localDate), { type: "image/png" })
            await navigator.share({ files: [file], text: "My session on Goatza" })
        } catch (error) {
            if (!isAbort(error)) show({ title: "Couldn't share the image", variant: "error" })
        } finally {
            setBusy(null)
        }
    }

    const save = async () => {
        if (busy) return
        setBusy("save")
        try {
            const blob = await currentBlob()
            const url = URL.createObjectURL(blob)
            const anchor = document.createElement("a")
            anchor.href = url
            anchor.download = sessionCardFileName(localDate)
            anchor.click()
            URL.revokeObjectURL(url)
        } catch {
            show({ title: "Couldn't save the image", variant: "error" })
        } finally {
            setBusy(null)
        }
    }

    return (
        <TrainingSheet
            title="Share your session"
            onClose={onClose}
            footer={() => (
                <div className={styles.actions}>
                    {canShareFiles && (
                        <Button
                            fullWidth
                            loading={busy === "share"}
                            disabled={busy !== null || failed}
                            leftIcon={<Icon icon="mdi:share-variant" width={20} height={20} />}
                            onClick={() => void share()}
                        >
                            Share
                        </Button>
                    )}
                    <Button
                        fullWidth
                        variant={canShareFiles ? "outline" : "primary"}
                        loading={busy === "save"}
                        disabled={busy !== null || failed}
                        leftIcon={<Icon icon="mdi:download" width={20} height={20} />}
                        onClick={() => void save()}
                    >
                        Save image
                    </Button>
                </div>
            )}
        >
            {() => (
                <div className={styles.body}>
                    <div className={styles.group} role="radiogroup" aria-label="Card design">
                        {designs.map((row) => {
                            const locked = row.pro && !hasProDesigns
                            return (
                                <button
                                    key={row.key}
                                    type="button"
                                    role="radio"
                                    aria-checked={design === row.key}
                                    className={styles.chip}
                                    data-locked={locked ? "" : undefined}
                                    onClick={() => pickDesign(row)}
                                >
                                    {row.label}
                                    {locked && <ProBadge size="sm" />}
                                </button>
                            )
                        })}
                    </div>

                    <div className={styles.segment} role="radiogroup" aria-label="Format">
                        {FORMATS.map((row) => (
                            <button
                                key={row.key}
                                type="button"
                                role="radio"
                                aria-checked={format === row.key}
                                className={styles.segmentBtn}
                                onClick={() => setFormat(row.key)}
                            >
                                {row.label}
                            </button>
                        ))}
                    </div>

                    <div className={styles.previewWrap}>
                        <div className={styles.preview} data-format={format} aria-busy={!current}>
                            {failed ? (
                                <div className={styles.previewError} role="alert">
                                    <Icon icon="mdi:image-broken-variant" width={32} height={32} aria-hidden="true" />
                                    <p>Couldn&apos;t make the image.</p>
                                    <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
                                        Try again
                                    </Button>
                                </div>
                            ) : shown ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={shown.url}
                                    alt="Your session card"
                                    className={styles.image}
                                    data-stale={current ? undefined : ""}
                                />
                            ) : (
                                <div className={styles.skeleton} aria-label="Making your card" />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </TrainingSheet>
    )
}
