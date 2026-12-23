"use client"

/**
 * MatchDetailModal — the match page: one match, read-only. Editing is a
 * deliberate second step behind a button, and deleting a third behind a confirm.
 *
 * A PLAYED match leads with the score, then my numbers, how the goals went in,
 * the photos and the note. A FIXTURE leads with how far off it is, then the last
 * meetings with this opponent and the note written before it, and one big "Add
 * result", which wakes up at kick-off.
 *
 * ── The entry comes in as a prop, and that matters ────────────
 *
 * The owner looks it up in the loaded list on every render (see
 * useMatchDetailState) rather than handing over only what was tapped. So when
 * the edit sheet saves and closes, this re-renders from the refreshed list and
 * shows the new numbers, which is the exact moment somebody checks whether their
 * edit took. The last meetings are the one thing a list row doesn't carry.
 *
 * ── Deleting ─────────────────────────────────────────────────
 *
 * useDeleteMatch pulls the row out of the list at once. The owner keeps a
 * snapshot, so this stays mounted while the request runs: it shows "Deleting…",
 * closes on success, and on failure shows the error here with the row back in
 * the list. `onDeletingChange` is what tells the owner not to treat the missing
 * row as a reason to close.
 *
 * ── Stacking ─────────────────────────────────────────────────
 *
 * The log sheet and the share sheet open on top of this one and it stays mounted
 * underneath, so one back press lands here. `covered` (and the share store) is
 * how it knows to leave Esc to whatever is on top.
 */

import { useEffect, useId, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { Icon } from "@iconify/react"

import MediaLightbox from "@/shared/components/ImageLightbox/MediaLightbox"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useHtmlFlag } from "@/shared/hooks/useHtmlFlag"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { navigateAwayFromOverlays } from "@/shared/hooks/useBackToClose"
import { returnFocus } from "@/shared/services/focusReturn"
import { profilePath } from "@/shared/services/profileUrl"

import { useGuardedBack } from "@/shared/hooks/useGuardedBack"
import { entryLookupQuery, useDeleteMatch } from "../../hooks/useMatchDiary"
import { formatKickoff, formatMatchDay, hasKickedOff, matchCountdown } from "../../matchDates"
import {
    MATCH_FORMAT_LABELS,
    MATCH_TYPE_LABELS,
    VENUE_TYPE_LABELS,
    resultTone,
    scoreResultLabel,
    statDetail,
} from "../../matchDiaryMeta"
import { getMatchDiaryErrorMessage } from "../../services/matches.api"
import { useMatchShareStore } from "../../store/matchShare.store"
import { SELF_RATING_MAX, type MatchEntry } from "../../types"
import { HeadToHead, HighlightChips } from "../MatchPieces/MatchPieces"
import TeamCrest from "../TeamCrest/TeamCrest"
import styles from "./MatchDetailModal.module.css"
import { useImageFailed } from "@/shared/hooks/useImageFailed"
import {
    BackdropTransition,
    OverlayPresence,
    SheetTransition,
    useOverlayExiting,
} from "@/shared/components/ui/Overlay"

/** The result as one letter, under "VS" when there is no score to show it. */
const RESULT_LETTER = { win: "W", draw: "D", loss: "L" } as const

export type MatchDetailModalProps = {
    entry: MatchEntry
    /** Hand over to the log sheet, which opens on top of this modal. */
    onEdit: () => void
    /** The same sheet, on a fixture, already in Played mode. */
    onAddResult: () => void
    onClose: () => void
    /** Something is open on top, so Esc is not ours to answer. */
    covered?: boolean
    /** A delete has started, or has failed and left the match in place. */
    onDeletingChange?: (deleting: boolean) => void
}

export default function MatchDetailModal({
    entry,
    onEdit,
    onAddResult,
    onClose,
    covered = false,
    onDeletingChange,
}: MatchDetailModalProps) {
    const dialogRef = useRef<HTMLDivElement | null>(null)
    const [confirmingDelete, setConfirmingDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [deleteError, setDeleteError] = useState<string | null>(null)
    const [viewingPhoto, setViewingPhoto] = useState<number | null>(null)

    const deleteMatch = useDeleteMatch()
    const toast = useToast()
    const titleId = useId()
    const router = useRouter()
    const share = useMatchShareStore((s) => s.open)
    const sharing = useMatchShareStore((s) => s.target !== null)

    const isFixture = entry.status === "scheduled"
    const tone = isFixture ? "neutral" : resultTone(entry.result)
    const resultLabel = scoreResultLabel(entry.result, entry.decided_on_penalties)
    const hasScore = entry.team_score !== null && entry.opponent_score !== null
    const kickoff = formatKickoff(entry.kickoff_time)
    const countdown = isFixture ? matchCountdown(entry.date, entry.kickoff_time) : ""
    const canAddResult = isFixture && hasKickedOff(entry.date, entry.kickoff_time)

    /** "Sat 19 Dec · 4:30 PM · District League · Home · 7-a-side" */
    const whenLine = [
        formatMatchDay(entry.date),
        kickoff,
        entry.competition_name || MATCH_TYPE_LABELS[entry.match_type],
        entry.venue_type && VENUE_TYPE_LABELS[entry.venue_type],
        entry.match_format !== "eleven" && MATCH_FORMAT_LABELS[entry.match_format],
    ]
        .filter(Boolean)
        .join(" · ")

    /** What I did, beside the numbers: "Started · 78 min", "Left wing", … */
    const facts = [
        {
            label: "Played",
            value: [
                entry.appearance === "started" && "Started",
                entry.appearance === "sub" && "Came on",
                entry.minutes_played !== null && `${entry.minutes_played} min`,
            ]
                .filter(Boolean)
                .join(" · "),
        },
        { label: "Position", value: entry.position?.name ?? "" },
        { label: "Venue", value: entry.venue },
        // Only when the competition took its place above.
        {
            label: "Match type",
            value: entry.competition_name ? MATCH_TYPE_LABELS[entry.match_type] : "",
        },
    ].filter((fact) => fact.value)

    const clubPage = entry.career_entry?.organization
        ? profilePath(entry.career_entry.organization.username, "organization")
        : null

    // The last meetings come with the single match, never with a list row.
    const meetings = useQuery({ ...entryLookupQuery(entry.id), enabled: isFixture })

    useBodyScrollLock()
    // Full-screen below 768px, over the bars: the toasts stop offsetting for them.
    const isPhone = useMediaQuery("(max-width: 767px)")
    useHtmlFlag("chrome-covered", isPhone)

    // A back press while the delete runs is refused: it closes on the answer.
    const { guard, close } = useGuardedBack(onClose, () => deleting)
    // True while the close animation plays: Esc must not ask to close again.
    const exiting = useOverlayExiting()

    /** Focus in on open, and back to whatever opened it on close. */
    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null
        dialogRef.current?.focus({ preventScroll: true })
        return () => returnFocus(opener)
    }, [])

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return
            // Each of these answers its own Esc. Answering here too would close
            // this modal out from under it.
            if (covered || sharing || confirmingDelete || viewingPhoto !== null || exiting) return
            event.stopPropagation()
            if (!deleting) close()
        }

        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    })

    const handleDelete = async () => {
        setDeleteError(null)
        setDeleting(true)
        onDeletingChange?.(true)

        try {
            await deleteMatch.mutateAsync(entry.id)
            toast.show({
                title: "Match deleted",
                variant: "success",
                icon: "mdi:trash-can-outline",
            })
            close()
        } catch (err) {
            // The mutation has rolled the row back into the list and toasted, so
            // the modal stays open on a match that still exists. Said in here as
            // well, because the failure is something to act on while looking at it.
            setDeleteError(getMatchDiaryErrorMessage(err))
            setDeleting(false)
            onDeletingChange?.(false)
        }
    }

    return (
        <>
            {guard}

            <Portal>
                <BackdropTransition
                    className={styles.backdrop}
                    onClick={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (!deleting) close()
                    }}
                >
                    <SheetTransition
                        modalFrom={768}
                        ref={dialogRef}
                        tabIndex={-1}
                        className={styles.modal}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        aria-busy={deleting}
                    >
                        {/* ── Hero ── */}
                        <div className={styles.header} data-tone={tone}>
                            <div className={styles.headerTop}>
                                {isFixture ? (
                                    <span className={`${styles.chip} ${styles.chipScheduled}`}>
                                        {countdown || "Missing result"}
                                    </span>
                                ) : (
                                    // Nothing for a match with no result recorded.
                                    resultLabel && (
                                        <span
                                            className={`${styles.chip} ${styles.chipResult}`}
                                            data-tone={tone}
                                        >
                                            {resultLabel}
                                        </span>
                                    )
                                )}

                                <button
                                    type="button"
                                    className={styles.closeBtn}
                                    onClick={close}
                                    disabled={deleting}
                                    aria-label="Close"
                                >
                                    <Icon icon="mdi:close" width={20} height={20} />
                                </button>
                            </div>

                            {/* The match-up, read-only: crests over the names, the score
                                (or VS) between them. ONE heading holds just the names and
                                the score, so it reads "Kochi United 3 – 1 Riverside FC"
                                (or "… vs …"); the crests, the VS, the result letter and the
                                venue tag sit beside it in the same grid. The result is the
                                chip above, the venue is in the when-line below. */}
                            <div className={styles.matchUp}>
                                <TeamCrest
                                    name={entry.team_display}
                                    side="mine"
                                    className={styles.muCrestMine}
                                />
                                <TeamCrest
                                    name={entry.opponent_name}
                                    side="opponent"
                                    className={styles.muCrestOpp}
                                />
                                <h2 className={styles.muTitle} id={titleId}>
                                    <span className={styles.muNameMine}>
                                        {entry.team_display.trim() || "My team"}
                                    </span>{" "}
                                    {hasScore ? (
                                        <span className={styles.bigScore}>
                                            {entry.team_score} – {entry.opponent_score}
                                        </span>
                                    ) : (
                                        <span className="sr-only">vs</span>
                                    )}{" "}
                                    <span className={styles.muNameOpp}>
                                        {entry.opponent_name.trim() || "Opponent"}
                                    </span>
                                </h2>
                                {!hasScore && (
                                    <span className={styles.muMid} aria-hidden="true">
                                        <span className={styles.muVs}>VS</span>
                                        {/* An old match, or a sport with no score: the
                                            result is all there is, as a letter. */}
                                        {!isFixture && entry.result !== "na" && (
                                            <span className={styles.muBadge} data-tone={tone}>
                                                {RESULT_LETTER[entry.result]}
                                            </span>
                                        )}
                                    </span>
                                )}
                                {entry.venue_type && (
                                    <span className={styles.muVenue} aria-hidden="true">
                                        {VENUE_TYPE_LABELS[entry.venue_type]}
                                    </span>
                                )}
                            </div>

                            {entry.decided_on_penalties && (
                                <p className={styles.pensLine}>
                                    {entry.team_penalties}–{entry.opponent_penalties} on penalties
                                </p>
                            )}

                            <p className={styles.when}>{whenLine}</p>

                            <HighlightChips highlights={entry.highlights} />
                        </div>

                        <div className={styles.body}>
                            {/* ── My stats ── All of them. */}
                            {entry.stats.length > 0 && (
                                <div className={styles.tiles}>
                                    {entry.stats.map((stat) => {
                                        const display = statDetail(stat)

                                        return (
                                            <div
                                                key={stat.stat_field_id}
                                                className={styles.tile}
                                            >
                                                <span className={styles.tileValue}>
                                                    {display.value}
                                                    {display.unit && (
                                                        <span
                                                            className={styles.tileUnit}
                                                        >
                                                            {display.unit}
                                                        </span>
                                                    )}
                                                </span>
                                                <span className={styles.tileLabel}>
                                                    {display.label}
                                                </span>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}

                            {facts.length > 0 && (
                                <dl className={styles.facts}>
                                    {facts.map((fact) => (
                                        <div key={fact.label} className={styles.fact}>
                                            <dt>{fact.label}</dt>
                                            <dd>{fact.value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}

                            {/* Absent when unrated: five empty outlines would read
                                as "rated zero", which the form cannot produce. */}
                            {entry.self_rating !== null && (
                                <div className={styles.rating}>
                                    <span className={styles.ratingLabel}>
                                        How you felt you played
                                    </span>
                                    <span
                                        className={styles.ratingStars}
                                        role="img"
                                        aria-label={`${entry.self_rating} out of ${SELF_RATING_MAX}`}
                                    >
                                        {Array.from({ length: SELF_RATING_MAX }, (_, index) => (
                                            <Icon
                                                key={index}
                                                icon={
                                                    index < (entry.self_rating ?? 0)
                                                        ? "mdi:star"
                                                        : "mdi:star-outline"
                                                }
                                                width={20}
                                                height={20}
                                                aria-hidden="true"
                                            />
                                        ))}
                                    </span>
                                </div>
                            )}

                            {entry.goals.length > 0 && (
                                <section>
                                    {/* Not "My goals": these are the ones described, which can
                                        be fewer than were scored. */}
                                    <h3 className={styles.sectionTitle}>How I scored</h3>
                                    <ul className={styles.goals}>
                                        {entry.goals.map((goal, index) => (
                                            <li key={index}>
                                                <Icon
                                                    icon="mdi:soccer"
                                                    width={16}
                                                    height={16}
                                                    aria-hidden="true"
                                                />
                                                {goal.method_label}
                                                {goal.minute !== null && ` · ${goal.minute}'`}
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            {isFixture && (
                                <HeadToHead
                                    opponent={entry.opponent_name}
                                    rows={meetings.data?.head_to_head_preview ?? []}
                                />
                            )}

                            {entry.photos.length > 0 && (
                                <ul className={styles.photos} aria-label="Photos">
                                    {entry.photos.map((photo, index) => (
                                        <li key={photo.id}>
                                            <MatchPhoto
                                                url={photo.url}
                                                index={index}
                                                total={entry.photos.length}
                                                onOpen={() => setViewingPhoto(index)}
                                            />
                                        </li>
                                    ))}
                                </ul>
                            )}

                            {entry.video_url && (
                                <a
                                    className={styles.videoBtn}
                                    href={entry.video_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <Icon
                                        icon="mdi:play-circle-outline"
                                        width={20}
                                        height={20}
                                        aria-hidden="true"
                                    />
                                    Watch video
                                </a>
                            )}

                            {entry.notes.trim() && (
                                <div className={styles.note}>
                                    <span className={styles.noteLabel}>
                                        {isFixture ? "Your prep note" : "Your note"}
                                    </span>
                                    {/* pre-wrap: a note written as three short
                                        lines was written that way on purpose. */}
                                    <p className={styles.noteText}>{entry.notes}</p>
                                </div>
                            )}

                            {entry.career_entry && (
                                <div className={styles.club}>
                                    <span className={styles.clubLabel}>Playing for</span>
                                    {clubPage ? (
                                        <a
                                            className={styles.clubLink}
                                            href={clubPage}
                                            onClick={(event) => {
                                                // A new tab is the browser's business.
                                                if (event.metaKey || event.ctrlKey) return
                                                event.preventDefault()
                                                navigateAwayFromOverlays(clubPage, router)
                                            }}
                                        >
                                            {entry.career_entry.organization_name}
                                        </a>
                                    ) : (
                                        <span>{entry.career_entry.organization_name}</span>
                                    )}
                                    {/* Only `verified` earns the tick. */}
                                    {entry.career_entry.verification_status === "verified" && (
                                        <span
                                            className={styles.verified}
                                            role="img"
                                            aria-label="Verified"
                                        >
                                            <Icon
                                                icon="mdi:check-decagram"
                                                width={14}
                                                height={14}
                                                aria-hidden="true"
                                            />
                                        </span>
                                    )}
                                </div>
                            )}

                            {deleteError && (
                                <p className={styles.error} role="alert">
                                    <Icon
                                        icon="mdi:alert-circle-outline"
                                        width={15}
                                        height={15}
                                    />
                                    {deleteError}
                                </p>
                            )}
                        </div>

                        {/* ── Footer ── */}
                        <div className={styles.footer}>
                            {isFixture ? (
                                <button
                                    type="button"
                                    className={styles.primaryBtn}
                                    onClick={onAddResult}
                                    disabled={deleting || !canAddResult}
                                >
                                    {deleting
                                        ? "Deleting…"
                                        : canAddResult
                                            ? "Add result"
                                            : "Add result after kick-off"}
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className={styles.primaryBtn}
                                    onClick={() =>
                                        share({ kind: "match", matchId: entry.id, date: entry.date })
                                    }
                                    disabled={deleting}
                                >
                                    <Icon
                                        icon="mdi:share-variant"
                                        width={18}
                                        height={18}
                                        aria-hidden="true"
                                    />
                                    {deleting ? "Deleting…" : "Share"}
                                </button>
                            )}
                            <button
                                type="button"
                                className={styles.editBtn}
                                onClick={onEdit}
                                disabled={deleting}
                                aria-label={isFixture ? "Edit fixture" : "Edit match"}
                            >
                                <Icon
                                    icon="mdi:pencil-outline"
                                    width={18}
                                    height={18}
                                    aria-hidden="true"
                                />
                                Edit
                            </button>
                            {/* aria-disabled, not disabled: ConfirmDialog hands
                                focus back here as it closes, and a disabled button
                                cannot take it. Focus would fall to <body>, and a
                                failed delete would leave it there. */}
                            <button
                                type="button"
                                className={styles.trashBtn}
                                onClick={() => {
                                    if (!deleting) setConfirmingDelete(true)
                                }}
                                aria-disabled={deleting || undefined}
                                aria-label="Delete match"
                            >
                                {deleting ? (
                                    <span
                                        className={styles.spinner}
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <Icon
                                        icon="mdi:trash-can-outline"
                                        width={20}
                                        height={20}
                                    />
                                )}
                            </button>
                        </div>
                    </SheetTransition>
                </BackdropTransition>

                <ConfirmDialog
                    open={confirmingDelete}
                    title="Delete this match?"
                    message="This can't be undone."
                    confirmLabel="Delete"
                    cancelLabel="Cancel"
                    tone="danger"
                    onConfirm={() => {
                        setConfirmingDelete(false)
                        void handleDelete()
                    }}
                    onCancel={() => setConfirmingDelete(false)}
                />

                <OverlayPresence>
                    {viewingPhoto !== null && (
                        <MediaLightbox
                            media={entry.photos.map((photo) => ({
                                id: photo.id,
                                media_type: "image" as const,
                                file_url: photo.url,
                            }))}
                            startIndex={viewingPhoto}
                            label="Match photos"
                            onClose={() => setViewingPhoto(null)}
                        />
                    )}
                </OverlayPresence>
            </Portal>
        </>
    )
}

/**
 * One photo in the strip. A photo whose file has gone (deleted, an expired
 * link) becomes a quiet "Photo unavailable" tile of the same size, never the
 * browser's broken-image box. It is not a button: there is nothing to view, so
 * it does not open the viewer. The owner takes it off in Edit. Each photo owns
 * its own useImageFailed, so the others are unaffected.
 */
function MatchPhoto({
    url,
    index,
    total,
    onOpen,
}: {
    url: string
    index: number
    total: number
    onOpen: () => void
}) {
    const { failed, imgProps } = useImageFailed(url)

    if (failed) {
        return (
            <div className={styles.photoUnavailable}>
                <Icon icon="mdi:image-off-outline" width={26} height={26} aria-hidden="true" />
                <span>Photo unavailable</span>
            </div>
        )
    }

    return (
        <button
            type="button"
            className={styles.photoBtn}
            onClick={onOpen}
            aria-label={`View photo ${index + 1} of ${total}`}
        >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
                src={url}
                alt=""
                className={styles.photo}
                loading="lazy"
                decoding="async"
                {...imgProps}
            />
        </button>
    )
}
