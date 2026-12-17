"use client"

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"

import Portal from "@/shared/components/ui/Portal/Portal"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useVisualViewport } from "@/shared/hooks/useVisualViewport"
import styles from "./MembersSheet.module.css"

/**
 * The surface both of this feature's overlays stand on: a bottom sheet on a phone,
 * a dialog on desktop. It follows the overlay rules in CLAUDE.md. Scroll lock, one
 * history entry so Android's back closes it, and the visible area so the footer
 * stays above the keyboard. Mounts only while open, like ConfirmDialog.
 *
 * It opens and closes through the shared overlay transitions, so whatever mounts
 * it must sit inside an OverlayPresence: wrap the `{open && <XSheet/>}` at the
 * call site. The sheet then stays mounted while it slides away, and the scroll
 * lock and history entry are let go after the exit, not before it.
 *
 * `children` is a function so the content can close the sheet through
 * `requestClose`, which is what consumes the history entry it pushed.
 */
export default function MembersSheet({
  title,
  onClose,
  footer,
  children,
}: {
  title: string
  onClose: () => void
  footer?: (close: () => void) => ReactNode
  children: (close: () => void) => ReactNode
}) {
  useBodyScrollLock()
  useVisualViewport()
  const { requestClose } = useBackToClose(onClose)

  return (
    <Portal>
      <BackdropTransition
        className={styles.backdrop}
        onClick={(event) => {
          if (event.target === event.currentTarget) requestClose()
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
            <button
              type="button"
              className={styles.close}
              onClick={requestClose}
              aria-label="Close"
            >
              <Icon icon="mdi:close" width={20} height={20} />
            </button>
          </div>
          <div className={styles.body}>{children(requestClose)}</div>
          {footer && <div className={styles.footer}>{footer(requestClose)}</div>}
        </SheetTransition>
      </BackdropTransition>
    </Portal>
  )
}
