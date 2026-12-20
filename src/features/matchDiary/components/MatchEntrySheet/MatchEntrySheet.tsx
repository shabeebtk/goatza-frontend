"use client"

/**
 * MatchEntrySheet — log a played match, add a fixture, put a result on one,
 * edit either. ONE sheet for all of them, because the fields are the same
 * fields.
 *
 * The design target is a player on the bus home, one-handed, tired, on a
 * mid-range Android phone: FIFTEEN SECONDS from tap to saved. So the sheet opens
 * on the short part (date, team, opponent, score, my goals, my assists) and
 * everything else waits under "More details".
 *
 * This file is the shell: the scroll lock, the history entry, focus, and the
 * wait for the two catalogs the form needs its defaults from. The form is
 * MatchEntryForm, a separate component so `useForm` gets real defaults on its
 * first render instead of having them patched in over an empty one.
 *
 * NO SPORT IS NAMED ANYWHERE IN HERE. Every stat, its label, its unit and
 * whether it takes decimals comes from `useMatchStatFields(sportId)`, which also
 * says whether the sport keeps a score.
 */

import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Icon } from "@iconify/react"

import { useMyUserSports, useSportsList } from "@/features/profile/hooks/useSportsQueries"
import {
    BackdropTransition,
    SheetTransition,
    useOverlayExiting,
} from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useGuardedBack } from "@/shared/hooks/useGuardedBack"
import { useHtmlFlag } from "@/shared/hooks/useHtmlFlag"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { revealChrome } from "@/shared/hooks/useScrollChrome"
import { useVisualViewport } from "@/shared/hooks/useVisualViewport"
import { returnFocus } from "@/shared/services/focusReturn"
import { reanchorFixedElements, settleViewport } from "@/shared/utils/settleViewport"

import { useMyMatchOutbox, type MatchOutboxItem } from "../../store/matchOutbox.store"
import type { MatchEntry, UpcomingMatch } from "../../types"
import { readDiaryHints } from "./diaryHints"
import MatchEntryForm, { sheetTitle } from "./MatchEntryForm"
import styles from "./MatchEntrySheet.module.css"

export type MatchEntrySheetProps = {
    /** The match being edited or given its result: the full row, when the diary has it. */
    entry?: MatchEntry | null
    /**
     * A fixture from the "Up next" strip, for when the full entry is not loaded.
     * The lighter shape is enough to put a result on it, and passing it beats
     * the alternative: a blank sheet, which would create a SECOND row for a
     * match the player already scheduled.
     */
    fixture?: UpcomingMatch | null
    /**
     * Open an existing fixture already in Played mode, prefilled from it. For
     * every "Add result": the player has said what they came to do.
     */
    startPlayed?: boolean
    /**
     * A match saved on this phone that the server refused, to be fixed. The
     * sheet opens on what the player had typed.
     */
    resume?: MatchOutboxItem | null
    onClose: () => void
}

export default function MatchEntrySheet({
    entry = null,
    fixture = null,
    startPlayed = false,
    resume = null,
    onClose,
}: MatchEntrySheetProps) {
    const { data: sports, isLoading: sportsLoading } = useSportsList()
    const { data: mySports, isLoading: mySportsLoading } = useMyUserSports()

    const qc = useQueryClient()
    // Computed exactly once, on mount: these are defaults, and a suggestion row
    // that reshuffled itself while somebody was reading it would be worse than
    // no suggestions.
    const [hints] = useState(() => readDiaryHints(qc))

    // An edit still waiting on this phone is newer than the row the list holds.
    const { pending, failed } = useMyMatchOutbox()
    const existingId = entry?.id ?? fixture?.id ?? null
    const [queued] = useState(
        () =>
            resume ??
            [...pending, ...failed].find((item) => item.id === existingId) ??
            null
    )

    // Taken during the first render: a child's effect moves focus into the
    // sheet, and children's effects run before this component's would.
    const [opener] = useState(() =>
        typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)
    )

    useBodyScrollLock()
    // The backdrop follows the visible area, so the footer stays above the keys.
    useVisualViewport()
    // Full-screen below 768px, over the bars: the toasts stop offsetting for them.
    const isPhone = useMediaQuery("(max-width: 767px)")
    useHtmlFlag("chrome-covered", isPhone)

    // Declared after the scroll lock, so it runs after the release: however the
    // sheet goes away, the page has its bars back and iOS has re-anchored the
    // fixed elements, and focus returns to whatever opened it.
    useEffect(
        () => () => {
            revealChrome()
            reanchorFixedElements()
            returnFocus(opener)
        },
        [opener]
    )

    /** The form's say over a back press. It only exists once the form does. */
    const interceptBackRef = useRef<(() => boolean) | null>(null)

    // settleViewport lives here because every way out comes through this: Save,
    // Discard, the X, Esc, the backdrop and the back gesture.
    const { guard, close } = useGuardedBack(
        () => {
            void settleViewport()
            onClose()
        },
        () => interceptBackRef.current?.() ?? false
    )

    const ready = !sportsLoading && !mySportsLoading
    // True while the close animation plays: Esc must not ask to close again.
    const exiting = useOverlayExiting()
    const loadingRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        if (ready) return
        loadingRef.current?.focus({ preventScroll: true })
    }, [ready])

    useEffect(() => {
        if (ready) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !exiting) close()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    })

    if (ready) {
        return (
            <>
                {guard}
                <MatchEntryForm
                    entry={entry}
                    fixture={fixture}
                    startPlayed={startPlayed}
                    queued={queued}
                    sports={sports ?? []}
                    mySports={mySports ?? []}
                    hints={hints}
                    closeSheet={close}
                    interceptBackRef={interceptBackRef}
                />
            </>
        )
    }

    const loadingTitle = sheetTitle({
        isEdit: existingId !== null,
        openedAsFixture: entry ? entry.status === "scheduled" : fixture !== null,
        status: startPlayed ? "played" : "scheduled",
    })

    return (
        <>
            {guard}
            <Portal>
                {/* Dismissible even while loading: if the catalog request hangs
                    there has to be a way out that isn't reloading the app. */}
                <BackdropTransition
                    className={styles.backdrop}
                    onClick={(event) => {
                        if (event.target === event.currentTarget) close()
                    }}
                >
                    <SheetTransition
                        modalFrom={768}
                        ref={loadingRef}
                        tabIndex={-1}
                        className={styles.sheet}
                        role="dialog"
                        aria-modal="true"
                        aria-label={loadingTitle}
                    >
                        <div className={styles.header}>
                            <h2 className={styles.headerTitle}>{loadingTitle}</h2>
                            <button
                                type="button"
                                className={styles.closeBtn}
                                onClick={close}
                                aria-label="Close"
                            >
                                <Icon icon="mdi:close" width={20} height={20} />
                            </button>
                        </div>
                        <div className={styles.loadingBody}>
                            <span className={styles.miniSpinner} aria-hidden="true" />
                            Loading…
                        </div>
                    </SheetTransition>
                </BackdropTransition>
            </Portal>
        </>
    )
}
