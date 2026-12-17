"use client"

import type { ReactNode } from "react"
import { Icon } from "@iconify/react"

import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useVisualViewport } from "@/shared/hooks/useVisualViewport"
import styles from "./ScoutSheet.module.css"

/**
 * The surface every scouting overlay stands on: a bottom sheet on a phone, a
 * dialog from 768px. Copied from squads' SquadSheet rather than shared, so
 * neither feature's sheet changes under the other. It follows the overlay rules
 * in CLAUDE.md: scroll lock, one history entry so Android's back closes it, and
 * the visible area so a footer stays above the keyboard. Mounts only while open.
 *
 * `children` and `footer` are functions so the content can close the sheet
 * through `close`, which consumes the history entry it pushed, or leave for
 * another page through `navigateAway`, which leaves no overlay entry behind.
 *
 * Callers mount it inside an OverlayPresence (`{open && <XSheet/>}`) so it
 * stays mounted while it slides away: the scroll lock and the history entry
 * are released after the exit, not before it.
 */
export default function ScoutSheet({
  title,
  onClose,
  footer,
  children,
}: {
  title: string
  onClose: () => void
  footer?: (close: () => void, navigateAway: (href: string) => void) => ReactNode
  children: (close: () => void, navigateAway: (href: string) => void) => ReactNode
}) {
  useBodyScrollLock()
  useVisualViewport()
  const { requestClose, navigateAway } = useBackToClose(onClose)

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
          <div className={styles.body}>{children(requestClose, navigateAway)}</div>
          {footer && <div className={styles.footer}>{footer(requestClose, navigateAway)}</div>}
        </SheetTransition>
      </BackdropTransition>
    </Portal>
  )
}
