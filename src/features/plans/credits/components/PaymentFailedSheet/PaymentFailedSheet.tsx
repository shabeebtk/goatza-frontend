"use client"

/**
 * The wallet's result sheet for a payment Razorpay said failed (a pack, or
 * monthly credits): BillingResult's failed state, in a sheet, so the wallet
 * stays underneath. Bottom sheet on a phone, dialog from 768px; the one scroll
 * lock, one history entry (back closes it), focus kept inside and given back,
 * Escape closes. Mounted only while open, inside the wallet's OverlayPresence,
 * so it slides away before the lock and the history entry are released.
 */

import { useEffect, useRef } from "react"
import Link from "next/link"

import { useFocusTrap } from "@/features/onboarding/hooks/useFocusTrap"
import { BackdropTransition, SheetTransition } from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"

import PaymentFailedPanel from "../../../components/BillingResult/PaymentFailedPanel"
import resultStyles from "../../../components/BillingResult/BillingResultScreen.module.css"
import styles from "./PaymentFailedSheet.module.css"

export const NOTHING_CHARGED_LINE = "Nothing was charged."

export default function PaymentFailedSheet({
  reason,
  onClose,
}: {
  reason: string
  onClose: () => void
}) {
  useBodyScrollLock(true)
  const { requestClose } = useBackToClose(onClose)
  const sheetRef = useRef<HTMLDivElement>(null)
  useFocusTrap(sheetRef, true)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      requestClose()
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [requestClose])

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
          ref={sheetRef}
          className={styles.sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby="credits-payment-failed-title"
          tabIndex={-1}
        >
          <div className={styles.handle} aria-hidden="true" />
          <div className={styles.scroll}>
            <PaymentFailedPanel
              titleAs="h2"
              titleId="credits-payment-failed-title"
              lead={NOTHING_CHARGED_LINE}
              reason={reason}
              actions={
                <>
                  <button type="button" className={resultStyles.primary} onClick={requestClose}>
                    Try again
                  </button>
                  <Link href="/contact" className={resultStyles.secondary}>
                    Contact support
                  </Link>
                </>
              }
            />
          </div>
        </SheetTransition>
      </BackdropTransition>
    </Portal>
  )
}
