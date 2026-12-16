"use client"

/**
 * useGuardedBack — one history entry for an overlay that may refuse a back press.
 *
 * useBackToClose consumes its entry on popstate and then calls back, so by the
 * time an overlay hears the press the entry is already gone. The diary's sheet
 * wants that press to ask "discard?" when the form is dirty, and the detail
 * modal wants to stay put while a delete is running, and OrgPhotoCropSheet
 * while Apply is uploading. So the hook lives in a null component that is
 * remounted by `key` after a refused press, which reserves a fresh entry. Same
 * shape as the back handling in CreateRecruitmentModal.
 *
 * Every self-close goes through `close()`, which walks back through the entry so
 * it is never left behind. The overlay is closed by the pop, not before it.
 */

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"

import { useBackToClose, whenHistorySettled, type BackToClose } from "@/shared/hooks/useBackToClose"

function BackGuard({
    onBack,
    controlRef,
}: {
    onBack: () => void
    controlRef: RefObject<BackToClose | null>
}) {
    const back = useBackToClose(onBack)

    useEffect(() => {
        controlRef.current = back
        return () => {
            controlRef.current = null
        }
    }, [back, controlRef])

    return null
}

/** Mounts `children` once no pop of ours is on its way (see `settleFirst`). */
function OnceHistorySettles({ children }: { children: ReactNode }) {
    const [settled, setSettled] = useState(false)
    useEffect(() => whenHistorySettled(() => setSettled(true)), [])
    return settled ? children : null
}

export function useGuardedBack(
    onClose: () => void,
    /** Return true to refuse a back press and keep the overlay open. */
    intercept?: () => boolean,
    /**
     * `settleFirst`: for a guard a SCREEN mounts only once it has something to
     * lose (`{dirty && guard}`), rather than with an overlay that just opened.
     *
     * What made the screen dirty is often a sheet closing: the picker hands over
     * its exercises and walks back through its own history entry in the same
     * tap. history.back() is asynchronous, so a guard mounted there pushed its
     * entry ON TOP of the picker's, the picker's back landed on the wrong one,
     * and the guard read it as the player leaving: "Discard changes?" over a log
     * they had only just started. Waiting means that pop has landed before the
     * guard reserves anything.
     */
    { settleFirst = false }: { settleFirst?: boolean } = {}
) {
    const controlRef = useRef<BackToClose | null>(null)
    const closingRef = useRef(false)
    const [epoch, setEpoch] = useState(0)

    const onBack = () => {
        if (closingRef.current) {
            closingRef.current = false
            onClose()
            return
        }
        if (intercept?.()) {
            setEpoch((current) => current + 1)
            return
        }
        onClose()
    }

    const close = () => {
        if (!controlRef.current) {
            onClose()
            return
        }
        closingRef.current = true
        controlRef.current.requestClose()
    }

    const backGuard = <BackGuard key={epoch} onBack={onBack} controlRef={controlRef} />

    return {
        /** Render this before anything that can stack on top of the overlay. */
        guard: settleFirst ? <OnceHistorySettles>{backGuard}</OnceHistorySettles> : backGuard,
        close,
    }
}
