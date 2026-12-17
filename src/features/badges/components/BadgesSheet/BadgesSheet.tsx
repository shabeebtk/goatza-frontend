"use client"

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"
import { useRouter } from "next/navigation"

import Portal from "@/shared/components/ui/Portal/Portal"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import { navigateAwayFromOverlays } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useGuardedBack } from "@/shared/hooks/useGuardedBack"
import styles from "./BadgesSheet.module.css"

/**
 * The surface the badge overlays stand on: a bottom sheet on a phone, a dialog
 * from 768px. Copied from training's TrainingSheet rather than shared (the
 * repo's rule for sheets, so neither feature's changes under the other), and
 * trimmed: no form, so no footer, no "Discard?" and no keyboard handling.
 *
 * It follows the overlay rules in CLAUDE.md: scroll lock, and one history
 * entry so the phone's back closes it. Mounts only while open. `children`
 * gets `close` (consumes the entry) and `navigateAway` (leaves for another
 * page without leaving an overlay entry behind).
 *
 * It opens and closes through the shared overlay transitions, so whatever
 * mounts it must sit inside an OverlayPresence (wrap the `{open && …}` at the
 * call site): the sheet then stays mounted while it slides away.
 */
export default function BadgesSheet({
    title,
    onClose,
    children,
}: {
    title: string
    onClose: () => void
    children: (close: () => void, navigateAway: (href: string) => void) => ReactNode
}) {
    useBodyScrollLock()
    const router = useRouter()
    const { guard, close } = useGuardedBack(onClose)
    const navigateAway = (href: string) => navigateAwayFromOverlays(href, router)

    return (
        <Portal>
            {guard}
            <BackdropTransition
                className={styles.backdrop}
                onClick={(event) => {
                    if (event.target === event.currentTarget) close()
                }}
            >
                <SheetTransition
                    modalFrom={768}
                    className={styles.sheet}
                    role="dialog"
                    aria-modal="true"
                    aria-label={title}
                >
                    <div className={styles.handle} aria-hidden="true" />
                    <div className={styles.header}>
                        <h2 className={styles.title}>{title}</h2>
                        <button type="button" className={styles.close} onClick={close} aria-label="Close">
                            <Icon icon="mdi:close" width={22} height={22} />
                        </button>
                    </div>
                    <div className={styles.body}>{children(close, navigateAway)}</div>
                </SheetTransition>
            </BackdropTransition>
        </Portal>
    )
}
