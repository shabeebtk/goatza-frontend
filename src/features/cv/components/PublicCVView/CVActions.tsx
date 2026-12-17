"use client"

/**
 * The CV's action row — the interactive part of the hero, kept in its own
 * client island so the CV itself stays a server component.
 *
 * One clear primary action, then the tools:
 *   0. Contact       → the phone sheet (Call / WhatsApp / Copy number). Only
 *      when the payload carries `contact`, i.e. the owner turned "Show phone
 *      number" on. Without it there is no Contact button at all — the footer's
 *      "View full profile on Goatza" is the way to reach them.
 *   1. Save as PDF   → `window.print()`. There is no server-rendered PDF and
 *      that is deliberate (spec §2.6, v2): the browser's own print dialog
 *      already produces a correct, selectable, correctly-paginated PDF from the
 *      print stylesheet, on every platform, with nothing to maintain. It is
 *      the primary button when there is no Contact.
 *   2. QR            → the sheet a coach scans.
 *   3. Copy link     → the absolute CV URL.
 *   4. Share via…    → navigator.share, hidden entirely when unavailable.
 *      Feature-detected rather than try/caught, like ProfileShareMenu: a button
 *      that does nothing on desktop Chrome is worse than a button that is not
 *      there.
 *
 * The whole row is hidden in print — see the `@media print` block in
 * PublicCVView.module.css.
 */

import { useState, useSyncExternalStore } from "react"
import { Icon } from "@iconify/react"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import CVContactSheet from "../CVContactSheet/CVContactSheet"
import CVQrSheet from "../CVQrSheet/CVQrSheet"
import styles from "./PublicCVView.module.css"

/** Module-level so useSyncExternalStore doesn't resubscribe every render. */
const subscribeToNothing = () => () => {}

export default function CVActions({
  url,
  name,
  phone = null,
}: {
  url: string
  name: string
  /** Present only when the owner switched "Show phone number" on. */
  phone?: string | null
}) {
  const toast = useToast()
  const [qrOpen, setQrOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)

  const canNativeShare = useSyncExternalStore(
    subscribeToNothing,
    () =>
      typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false
  )

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.show({
        title: "Link copied",
        variant: "success",
        position: "top-center",
        duration: 2000,
      })
    } catch {
      toast.show({
        title: "Couldn't copy automatically",
        message: url,
        variant: "warning",
        position: "top-center",
        duration: 5000,
      })
    }
  }

  const handleShare = async () => {
    try {
      await navigator.share({ title: `${name} — Sports CV`, url })
    } catch {
      // AbortError when the OS sheet is dismissed. Nothing to report.
    }
  }

  return (
    <>
      <div className={styles.actions}>
        {phone && (
          <button
            type="button"
            className={styles.contactButton}
            onClick={() => setContactOpen(true)}
          >
            <Icon icon="mdi:phone-outline" width={18} height={18} aria-hidden="true" />
            Contact
          </button>
        )}

        <div className={styles.tools}>
          <button
            type="button"
            className={phone ? styles.tool : `${styles.tool} ${styles.toolPrimary}`}
            onClick={() => window.print()}
          >
            <Icon icon="mdi:file-download-outline" width={17} height={17} aria-hidden="true" />
            Save as PDF
          </button>

          <button
            type="button"
            className={styles.tool}
            onClick={() => setQrOpen(true)}
          >
            <Icon icon="mdi:qrcode" width={17} height={17} aria-hidden="true" />
            QR code
          </button>

          <button type="button" className={styles.tool} onClick={handleCopy}>
            <Icon icon="mdi:link-variant" width={17} height={17} aria-hidden="true" />
            Copy link
          </button>

          {canNativeShare && (
            <button type="button" className={styles.tool} onClick={handleShare}>
              <Icon icon="mdi:export-variant" width={17} height={17} aria-hidden="true" />
              Share via…
            </button>
          )}
        </div>
      </div>

      <CVQrSheet
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        url={url}
        name={name}
      />

      {phone && (
        <CVContactSheet
          open={contactOpen}
          onClose={() => setContactOpen(false)}
          phone={phone}
          name={name}
        />
      )}
    </>
  )
}
