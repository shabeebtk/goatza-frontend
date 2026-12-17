"use client"

/**
 * What the CV's Contact button opens: the player's number, and the two ways a
 * coach actually uses it — a call, or a WhatsApp message.
 *
 * Only ever mounted when the payload carries `contact`, i.e. the owner turned
 * "Show phone number" on. The number is the stored one, never reformatted:
 * it is what the player typed, and a coach copying it by hand should see the
 * same digits the player would read out.
 *
 * WhatsApp is offered only when the number can be read with its country code
 * (see `whatsappNumber`): a guessed prefix would open a chat with a stranger.
 *
 * Same overlay family as CVQrSheet (bottom sheet on a phone, dialog from
 * 560px), plus a history entry so the phone's back gesture closes the sheet
 * rather than leaving the CV.
 */

import { useEffect, useId, useRef } from "react"
import { Icon } from "@iconify/react"

import {
  BackdropTransition,
  OverlayPresence,
  SheetTransition,
} from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { returnFocus } from "@/shared/services/focusReturn"
import { phoneTelHref, whatsappNumber } from "../../cvMeta"
import styles from "./CVContactSheet.module.css"

interface CVContactSheetProps {
  open: boolean
  onClose: () => void
  phone: string
  /** Whose CV — for the title and the WhatsApp opener. */
  name: string
}

function CVContactSheetInner({ onClose, phone, name }: Omit<CVContactSheetProps, "open">) {
  const toast = useToast()
  const titleId = useId()
  const sheetRef = useRef<HTMLDivElement>(null)

  useBodyScrollLock()
  const { requestClose } = useBackToClose(onClose)

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    sheetRef.current?.focus({ preventScroll: true })
    return () => returnFocus(previouslyFocused)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [requestClose])

  const firstName = name.trim().split(/\s+/)[0] || name
  const wa = whatsappNumber(phone)
  const waHref = wa
    ? `https://wa.me/${wa}?text=${encodeURIComponent(
        `Hi ${firstName}, I saw your Sports CV on Goatza.`
      )}`
    : null

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(phone)
      toast.show({
        title: "Number copied",
        variant: "success",
        position: "top-center",
        duration: 2000,
      })
    } catch {
      // Blocked in some in-app browsers. The number is on screen anyway.
      toast.show({
        title: "Couldn't copy automatically",
        message: phone,
        variant: "warning",
        position: "top-center",
        duration: 5000,
      })
    }
  }

  return (
    <Portal>
      <BackdropTransition
        className={styles.backdrop}
        onClick={(e) => {
          if (e.target === e.currentTarget) requestClose()
        }}
      >
        <SheetTransition
          modalFrom={560}
          ref={sheetRef}
          className={styles.sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <div className={styles.handle} aria-hidden="true" />

          <div className={styles.header}>
            <h2 id={titleId} className={styles.title}>
              Contact {firstName}
            </h2>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={requestClose}
              aria-label="Close"
            >
              <Icon icon="mdi:close" width={20} height={20} />
            </button>
          </div>

          <p className={styles.number}>{phone}</p>

          <div className={styles.actions}>
            <a href={phoneTelHref(phone)} className={styles.primary}>
              <Icon icon="mdi:phone" width={18} height={18} aria-hidden="true" />
              Call
            </a>

            {waHref && (
              <a
                href={waHref}
                className={styles.secondary}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon icon="mdi:whatsapp" width={18} height={18} aria-hidden="true" />
                WhatsApp
              </a>
            )}

            <button type="button" className={styles.secondary} onClick={handleCopy}>
              <Icon icon="mdi:content-copy" width={16} height={16} aria-hidden="true" />
              Copy number
            </button>
          </div>
        </SheetTransition>
      </BackdropTransition>
    </Portal>
  )
}

export default function CVContactSheet({ open, ...rest }: CVContactSheetProps) {
  // OverlayPresence keeps the inner sheet mounted while it slides away.
  return (
    <OverlayPresence>
      {open && <CVContactSheetInner {...rest} />}
    </OverlayPresence>
  )
}
