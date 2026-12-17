"use client"

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"
import { useRouter } from "next/navigation"

import Portal from "@/shared/components/ui/Portal/Portal"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import { navigateAwayFromOverlays } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useGuardedBack } from "@/shared/hooks/useGuardedBack"
import { useVisualViewport } from "@/shared/hooks/useVisualViewport"
import styles from "./TrainingSheet.module.css"

/**
 * The surface every training overlay stands on: a bottom sheet on a phone, a
 * dialog from 768px. Copied from scouting's ScoutSheet rather than shared, so
 * neither feature's sheet changes under the other. It follows the overlay rules
 * in CLAUDE.md: scroll lock, one history entry so Android's back closes it, and
 * the visible area so a footer stays above the keyboard. Mounts only while open.
 *
 * It opens and closes through the shared overlay transitions, so whatever mounts
 * it must sit inside an OverlayPresence: wrap the `{open && <XSheet/>}` at the
 * call site. The sheet then stays mounted while it slides away, and the scroll
 * lock and history entry are let go after the exit, not before it.
 *
 * - `size="full"`: the whole phone screen (the exercise picker), a taller
 *   dialog from 768px.
 * - `intercept`: return true to refuse a back press (a dirty form asking
 *   "Discard?"). The sheet keeps its entry (useGuardedBack).
 *
 * `children` and `footer` are functions so the content can close the sheet
 * through `close`, which consumes the history entry, or leave for another page
 * through `navigateAway`, which leaves no overlay entry behind.
 */
export default function TrainingSheet({
    title,
    onClose,
    footer,
    children,
    size = "auto",
    intercept,
    headerAction,
}: {
    title: string
    onClose: () => void
    footer?: (close: () => void, navigateAway: (href: string) => void) => ReactNode
    children: (close: () => void, navigateAway: (href: string) => void) => ReactNode
    size?: "auto" | "full"
    intercept?: () => boolean
    headerAction?: ReactNode
}) {
    useBodyScrollLock()
    useVisualViewport()
    const router = useRouter()
    const { guard, close } = useGuardedBack(onClose, intercept)
    const navigateAway = (href: string) => navigateAwayFromOverlays(href, router)

    // A tap outside asks the same as back: a dirty form keeps itself open.
    const requestClose = () => {
        if (intercept?.()) return
        close()
    }

    return (
        <Portal>
            {guard}
            <BackdropTransition
                className={styles.backdrop}
                onClick={(event) => {
                    if (event.target === event.currentTarget) requestClose()
                }}
            >
                <SheetTransition
                    modalFrom={768}
                    className={styles.sheet}
                    data-size={size}
                    role="dialog"
                    aria-modal="true"
                    aria-label={title}
                >
                    {size !== "full" && <div className={styles.handle} aria-hidden="true" />}
                    <div className={styles.header}>
                        <h2 className={styles.title}>{title}</h2>
                        <div className={styles.headerEnd}>
                            {headerAction}
                            <button
                                type="button"
                                className={styles.close}
                                onClick={requestClose}
                                aria-label="Close"
                            >
                                <Icon icon="mdi:close" width={22} height={22} />
                            </button>
                        </div>
                    </div>
                    <div className={styles.body}>{children(close, navigateAway)}</div>
                    {footer && <div className={styles.footer}>{footer(close, navigateAway)}</div>}
                </SheetTransition>
            </BackdropTransition>
        </Portal>
    )
}
