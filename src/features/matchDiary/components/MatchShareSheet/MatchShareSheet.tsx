"use client"

/**
 * "Share this match", "Share your season" and "Share your player card": pick a
 * design and a shape, see the image, then Share (the phone's own sheet, where
 * the browser can hand it a file) or Save image. The structure is
 * TrainingShareSheet's.
 *
 * A design the plan doesn't include stays visible with its badge; a tap opens
 * the upgrade sheet and changes nothing. The card routes are the real rule: they
 * draw the free look, with the mark, for anything the API doesn't allow.
 *
 * One frame (`CardShareFrame`: the preview, its retry, Share and Save) and two
 * sets of controls. The match and season cards know their plan from the
 * entitlements; the player card reads its own payload first, because what it
 * can offer depends on the season (no match, no Ultimate; no moment, no
 * Milestone).
 */

import {
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type ReactNode,
} from "react"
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
    matchCardUrl,
    type CardFormat,
    type CardLook,
} from "../../card/matchCardImage"
import {
    PLAYER_DESIGN_HINTS,
    canPickDesign,
    firstPickableDesign,
    momentLabel,
    playerDesignOptions,
    type PlayerDesignGap,
} from "../../card/playerCardOptions"
import { usePlayerCardData } from "../../hooks/useMatchDiary"
import { useMatchFeatures } from "../../hooks/useMatchFeatures"
import type { MatchShareTarget } from "../../store/matchShare.store"
import type { PlayerCardDesign } from "../../types"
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

/** Where "Log a match" goes: the diary, with the log sheet open on a new match. */
export const LOG_A_MATCH_HREF = "/matches?log=new"

const subscribeToNothing = () => () => {}

const isAbort = (error: unknown) => (error as { name?: string } | null)?.name === "AbortError"

type Preview = { key: string; format: CardFormat; url: string; blob: Blob } | { key: string; failed: true }

type PlayerTarget = Extract<MatchShareTarget, { kind: "player" }>
type MatchOrSeasonTarget = Exclude<MatchShareTarget, { kind: "player" }>

export default function MatchShareSheet({
    target,
    onClose,
}: {
    target: MatchShareTarget
    onClose: () => void
}) {
    return target.kind === "player" ? (
        <PlayerCardSheet target={target} onClose={onClose} />
    ) : (
        <MatchCardSheet target={target} onClose={onClose} />
    )
}

// ── The frame every card shares ───────────────────────────────

function CardShareFrame({
    target,
    look,
    title,
    alt,
    shareText,
    fileName,
    empty,
    onClose,
    children,
}: {
    target: MatchShareTarget
    /** What to draw. Null while there is nothing to ask for yet (or nothing at all: `empty`). */
    look: CardLook | null
    title: string
    alt: string
    shareText: string
    fileName: string
    /** Said in place of the image when there is no card to make. */
    empty?: ReactNode
    onClose: () => void
    /** The pickers above the preview. `navigateAway` leaves for another page, closing the sheet. */
    children: (navigateAway: (href: string) => void) => ReactNode
}) {
    const { show } = useToast()
    const canShareFiles = useSyncExternalStore(subscribeToNothing, detectFileShare, () => false)

    const [attempt, setAttempt] = useState(0)
    const [preview, setPreview] = useState<Preview | null>(null)
    const [busy, setBusy] = useState<"share" | "save" | null>(null)

    const format = look?.format ?? "story"
    // The card's own address names everything that changes the image.
    const key = `${look ? matchCardUrl(target, look) : "none"}#${attempt}`
    const urls = useRef<string[]>([])

    useEffect(() => {
        if (!look) return
        const controller = new AbortController()
        const timer = setTimeout(() => {
            fetchMatchCardBlob(target, look, controller.signal)
                .then((blob) => {
                    if (controller.signal.aborted) return
                    const url = URL.createObjectURL(blob)
                    urls.current.splice(0).forEach((old) => URL.revokeObjectURL(old))
                    urls.current.push(url)
                    setPreview({ key, format: look.format, url, blob })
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
    }, [target, look, key])

    useEffect(() => {
        const made = urls.current
        return () => made.splice(0).forEach((url) => URL.revokeObjectURL(url))
    }, [])

    const current = look && preview?.key === key ? preview : null
    const ready = current && "blob" in current ? current : null
    // The last image stays, dimmed, while the next is made, but only in its shape.
    const shown = look && preview && "blob" in preview && preview.format === format ? preview : null

    const share = async () => {
        if (busy || !ready) return
        setBusy("share")
        try {
            const file = new File([ready.blob], fileName, { type: "image/png" })
            await navigator.share({ files: [file], text: shareText })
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
            title={title}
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
            {(_close, navigateAway) => (
                <div className={styles.body}>
                    {children(navigateAway)}

                    <div className={styles.previewWrap}>
                        {!look && empty ? (
                            <div className={`${styles.preview} ${styles.empty}`} data-format={format}>
                                {empty}
                            </div>
                        ) : (
                            <CardLoader
                                className={styles.preview}
                                format={format}
                                src={shown?.url ?? null}
                                alt={alt}
                                failed={Boolean(current && "failed" in current)}
                                stale={Boolean(shown) && !current}
                                roundKey={key}
                                onRetry={() => setAttempt((n) => n + 1)}
                            />
                        )}
                    </div>
                </div>
            )}
        </TrainingSheet>
    )
}

function FormatPicker({ format, onChange }: { format: CardFormat; onChange: (format: CardFormat) => void }) {
    return (
        <div className={styles.segment} role="radiogroup" aria-label="Format">
            {FORMATS.map((row) => (
                <button
                    key={row.key}
                    type="button"
                    role="radio"
                    aria-checked={format === row.key}
                    className={styles.segmentBtn}
                    onClick={() => onChange(row.key)}
                >
                    {row.label}
                </button>
            ))}
        </div>
    )
}

// ── A match or a season ───────────────────────────────────────

function MatchCardSheet({ target, onClose }: { target: MatchOrSeasonTarget; onClose: () => void }) {
    const features = useMatchFeatures()
    const cards = features.of("cards")

    const [design, setDesign] = useState<Design>("classic")
    const [format, setFormat] = useState<CardFormat>("story")
    const [mark, setMark] = useState(true)
    const look = useMemo(() => ({ design, format, mark }), [design, format, mark])

    return (
        <CardShareFrame
            target={target}
            look={look}
            title={target.kind === "match" ? "Share this match" : `Share your ${target.season} season`}
            alt={target.kind === "match" ? "Your match card" : "Your season card"}
            shareText={target.kind === "match" ? "My match on Goatza" : "My season on Goatza"}
            fileName={matchCardFileName(target)}
            onClose={onClose}
        >
            {() => (
                <>
                    <FormatPicker format={format} onChange={setFormat} />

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
                </>
            )}
        </CardShareFrame>
    )
}

// ── The player card ───────────────────────────────────────────

/** "Log a match to make this card", its first words the way there. */
function MatchesHint({ id, onLog }: { id: string; onLog: () => void }) {
    return (
        <p id={id} className={styles.hint}>
            <button type="button" className={styles.hintLink} onClick={onLog}>
                Log a match
            </button>{" "}
            to make this card
        </p>
    )
}

function PlayerCardSheet({ target, onClose }: { target: PlayerTarget; onClose: () => void }) {
    const features = useMatchFeatures()
    const card = usePlayerCardData(target.season, target.sportId)
    const payload = card.data
    const hintId = useId()

    const [format, setFormat] = useState<CardFormat>("story")
    const [picked, setPicked] = useState<PlayerCardDesign | null>(null)
    const [moment, setMoment] = useState<string | null>(target.milestone ?? null)

    const options = playerDesignOptions(payload)
    const pickedOption = options.find((option) => option.key === picked)
    const design = pickedOption && canPickDesign(pickedOption) ? pickedOption.key : firstPickableDesign(options)
    const gaps = [...new Set(options.map((option) => option.gap))].filter(
        (gap): gap is PlayerDesignGap => gap !== null
    )
    const anyLocked = options.some((option) => option.locked)

    const milestones = payload?.milestones ?? []
    // The one picked, else the newest; only the Milestone look names one.
    const momentId =
        design === "milestone" ? (milestones.find((row) => row.id === moment) ?? milestones[0])?.id : undefined

    const drawTarget = useMemo<MatchShareTarget>(
        () => ({ kind: "player", season: target.season, sportId: target.sportId, milestone: momentId }),
        [target.season, target.sportId, momentId]
    )
    // Asked for once the payload has answered: until then nobody knows which
    // look comes first. A failed read is not a wall: every look stays on offer
    // and the route draws what the plan allows.
    const settled = !card.isPending
    const look = useMemo(
        () => (settled && design ? { design, format, mark: true } : null),
        [settled, design, format]
    )

    return (
        <CardShareFrame
            target={drawTarget}
            look={look}
            title="Share your player card"
            alt="Your player card"
            shareText="My player card on Goatza"
            fileName={matchCardFileName(drawTarget, design ?? undefined)}
            onClose={onClose}
            empty={
                settled && !design ? (
                    <>
                        <Icon icon="mdi:card-account-details-star-outline" width={36} height={36} aria-hidden="true" />
                        <p className={styles.emptyText}>
                            {gaps.includes("matches")
                                ? PLAYER_DESIGN_HINTS.matches
                                : features.of("playerCards").message}
                        </p>
                    </>
                ) : undefined
            }
        >
            {(navigateAway) => (
                <>
                    <FormatPicker format={format} onChange={setFormat} />

                    <div className={styles.group} role="radiogroup" aria-label="Card design">
                        {options.map((option) => (
                            <button
                                key={option.key}
                                type="button"
                                role="radio"
                                aria-checked={design === option.key}
                                aria-disabled={option.gap ? true : undefined}
                                aria-describedby={option.gap ? `${hintId}-${option.gap}` : undefined}
                                className={styles.chip}
                                onClick={() => {
                                    if (option.gap) return
                                    if (option.locked) features.openUpgrade("playerCards")
                                    else setPicked(option.key)
                                }}
                            >
                                {option.label}
                                {option.locked && <ProBadge size="sm" />}
                            </button>
                        ))}
                    </div>

                    {gaps.map((gap) =>
                        gap === "matches" ? (
                            <MatchesHint
                                key={gap}
                                id={`${hintId}-${gap}`}
                                onLog={() => navigateAway(LOG_A_MATCH_HREF)}
                            />
                        ) : (
                            <p key={gap} id={`${hintId}-${gap}`} className={styles.hint}>
                                {PLAYER_DESIGN_HINTS[gap]}
                            </p>
                        )
                    )}

                    {design === "milestone" && milestones.length > 1 && (
                        <div className={styles.moments} role="radiogroup" aria-label="Moment">
                            {milestones.map((row) => (
                                <button
                                    key={row.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={momentId === row.id}
                                    className={`${styles.chip} ${styles.moment}`}
                                    onClick={() => setMoment(row.id)}
                                >
                                    {momentLabel(row)}
                                </button>
                            ))}
                        </div>
                    )}

                    {anyLocked && <p className={styles.lockedNote}>{features.of("playerCards").message}</p>}
                </>
            )}
        </CardShareFrame>
    )
}
