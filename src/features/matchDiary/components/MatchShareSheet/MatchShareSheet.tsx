"use client"

/**
 * "Share this match" and "Share your season": pick a design and a shape, see
 * the image, then Share (the phone's own sheet, where the browser can hand it a
 * file) or Save image. The structure is TrainingShareSheet's.
 *
 * A design the plan doesn't include stays visible with its badge; a tap opens
 * the upgrade sheet and changes nothing. The card route is the real rule: it
 * draws Classic, with the mark, for anything the API doesn't allow.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Icon } from "@iconify/react"

import PageSwitch from "@/features/orgPage/components/PageSwitch/PageSwitch"
import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import TrainingSheet from "@/features/training/components/TrainingSheet/TrainingSheet"
import {
    PREVIEW_DEBOUNCE_MS,
    detectFileShare,
} from "@/features/training/components/TrainingShareSheet/TrainingShareSheet"
import { Button } from "@/shared/components/ui"
import CardLoader from "@/shared/components/ui/CardLoader/CardLoader"
import { useToast } from "@/shared/components/ui/Toast/Toast"

import {
    fetchMatchCardBlob,
    matchCardFileName,
    type CardFormat,
} from "../../card/matchCardImage"
import { useMatchFeatures } from "../../hooks/useMatchFeatures"
import type { MatchShareTarget } from "../../store/matchShare.store"
import styles from "./MatchShareSheet.module.css"

const DESIGNS = [
    { key: "classic", label: "Classic" },
    { key: "pitch", label: "Pitch" },
    { key: "bold", label: "Bold" },
    { key: "minimal", label: "Minimal" },
] as const

type Design = (typeof DESIGNS)[number]["key"]

const FORMATS: { key: CardFormat; label: string }[] = [
    { key: "story", label: "Story" },
    { key: "post", label: "Post" },
]

const subscribeToNothing = () => () => {}

const isAbort = (error: unknown) => (error as { name?: string } | null)?.name === "AbortError"

type Preview = { key: string; format: CardFormat; url: string; blob: Blob } | { key: string; failed: true }

export default function MatchShareSheet({
    target,
    onClose,
}: {
    target: MatchShareTarget
    onClose: () => void
}) {
    const { show } = useToast()
    const features = useMatchFeatures()
    const cards = features.of("cards")
    const canShareFiles = useSyncExternalStore(subscribeToNothing, detectFileShare, () => false)

    const [design, setDesign] = useState<Design>("classic")
    const [format, setFormat] = useState<CardFormat>("story")
    const [mark, setMark] = useState(true)
    const [attempt, setAttempt] = useState(0)
    const [preview, setPreview] = useState<Preview | null>(null)
    const [busy, setBusy] = useState<"share" | "save" | null>(null)

    const key = `${design}:${format}:${mark}:${attempt}`
    const urls = useRef<string[]>([])

    useEffect(() => {
        const controller = new AbortController()
        const timer = setTimeout(() => {
            fetchMatchCardBlob(target, { design, format, mark }, controller.signal)
                .then((blob) => {
                    if (controller.signal.aborted) return
                    const url = URL.createObjectURL(blob)
                    urls.current.splice(0).forEach((old) => URL.revokeObjectURL(old))
                    urls.current.push(url)
                    setPreview({ key, format, url, blob })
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
    }, [target, design, format, mark, key])

    useEffect(() => {
        const made = urls.current
        return () => made.splice(0).forEach((url) => URL.revokeObjectURL(url))
    }, [])

    const current = preview?.key === key ? preview : null
    const ready = current && "blob" in current ? current : null
    // The last image stays, dimmed, while the next is made, but only in its shape.
    const shown = preview && "blob" in preview && preview.format === format ? preview : null

    const fileName = matchCardFileName(target)

    const share = async () => {
        if (busy || !ready) return
        setBusy("share")
        try {
            const file = new File([ready.blob], fileName, { type: "image/png" })
            await navigator.share({
                files: [file],
                text: target.kind === "match" ? "My match on Goatza" : "My season on Goatza",
            })
        } catch (error) {
            if (!isAbort(error)) show({ title: "Couldn't share the image", variant: "error" })
        } finally {
            setBusy(null)
        }
    }

    const save = () => {
        if (busy || !ready) return
        const anchor = document.createElement("a")
        anchor.href = ready.url
        anchor.download = fileName
        anchor.click()
    }

    return (
        <TrainingSheet
            title={target.kind === "match" ? "Share this match" : `Share your ${target.season} season`}
            onClose={onClose}
            footer={() => (
                <div className={styles.actions}>
                    {canShareFiles && (
                        <Button
                            fullWidth
                            loading={busy === "share"}
                            disabled={busy !== null || !ready}
                            leftIcon={<Icon icon="mdi:share-variant" width={20} height={20} />}
                            onClick={() => void share()}
                        >
                            Share
                        </Button>
                    )}
                    <Button
                        fullWidth
                        variant={canShareFiles ? "outline" : "primary"}
                        disabled={busy !== null || !ready}
                        leftIcon={<Icon icon="mdi:download" width={20} height={20} />}
                        onClick={save}
                    >
                        Save image
                    </Button>
                </div>
            )}
        >
            {() => (
                <div className={styles.body}>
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

                    <div className={styles.group} role="radiogroup" aria-label="Card design">
                        {DESIGNS.map((row) => {
                            const locked = row.key !== "classic" && cards.locked
                            return (
                                <button
                                    key={row.key}
                                    type="button"
                                    role="radio"
                                    aria-checked={design === row.key}
                                    className={styles.chip}
                                    onClick={() =>
                                        locked ? features.openUpgrade("cards") : setDesign(row.key)
                                    }
                                >
                                    {row.label}
                                    {locked && <ProBadge size="sm" />}
                                </button>
                            )
                        })}
                    </div>

                    {cards.locked ? (
                        <p className={styles.lockedNote}>{cards.message}</p>
                    ) : (
                        <div className={styles.mark}>
                            <span>Show “Made with Goatza”</span>
                            <PageSwitch
                                label="Show “Made with Goatza”"
                                checked={mark}
                                onChange={setMark}
                            />
                        </div>
                    )}

                    <div className={styles.previewWrap}>
                        <CardLoader
                            className={styles.preview}
                            format={format}
                            src={shown?.url ?? null}
                            alt={target.kind === "match" ? "Your match card" : "Your season card"}
                            failed={Boolean(current && "failed" in current)}
                            stale={Boolean(shown) && !current}
                            roundKey={key}
                            onRetry={() => setAttempt((n) => n + 1)}
                        />
                    </div>
                </div>
            )}
        </TrainingSheet>
    )
}
