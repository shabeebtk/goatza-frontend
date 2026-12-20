"use client"

/**
 * Writes what is in the form to this phone while the player types, so a locked
 * screen, a reload or a killed tab loses nothing. Renders nothing, and is its
 * own component so that watching every keystroke re-renders only this.
 *
 * A form that is back to what it opened with has no draft.
 */

import { useCallback, useEffect, useRef, type RefObject } from "react"
import { useFormContext, useWatch } from "react-hook-form"

import type { MatchPhotoPayload } from "../../services/matches.api"
import { clearDraft, writeDraft } from "../../store/matchDraft"
import type { MatchEntryFormValues } from "../../types"
import { sameFormValues } from "./formLogic"

const WRITE_AFTER_MS = 300

export default function DraftKeeper({
    userId,
    target,
    clientRef,
    clean,
    photos,
    photosTouched,
    doneRef,
}: {
    userId: string
    /** "new", or the id of the entry being written. */
    target: string
    clientRef: string | null
    /** The form with nothing in it worth keeping. */
    clean: MatchEntryFormValues
    /** The ones that have finished uploading. */
    photos: MatchPhotoPayload[]
    photosTouched: boolean
    /** True once the sheet has saved or discarded: from then on, write nothing. */
    doneRef: RefObject<boolean>
}) {
    const { control, getValues } = useFormContext<MatchEntryFormValues>()
    const values = useWatch({ control })

    const write = useCallback(() => {
        if (doneRef.current) return
        const current = getValues()
        if (!photosTouched && sameFormValues(current, clean)) {
            clearDraft(userId, target)
            return
        }
        writeDraft(userId, target, {
            clientRef,
            values: current,
            photos: photosTouched ? photos : null,
        })
    }, [clean, clientRef, doneRef, getValues, photos, photosTouched, target, userId])

    useEffect(() => {
        const timer = window.setTimeout(write, WRITE_AFTER_MS)
        return () => window.clearTimeout(timer)
    }, [values, write])

    // iOS freezes a page it hides and may never bring it back: no waiting then.
    const latest = useRef(write)
    useEffect(() => {
        latest.current = write
    }, [write])
    useEffect(() => {
        const flush = () => latest.current()
        const onHide = () => {
            if (document.visibilityState === "hidden") flush()
        }
        window.addEventListener("pagehide", flush)
        document.addEventListener("visibilitychange", onHide)
        return () => {
            window.removeEventListener("pagehide", flush)
            document.removeEventListener("visibilitychange", onHide)
        }
    }, [])

    return null
}
