"use client"

/**
 * Settings → Sports CV → Preview: the owner's CV exactly as a visitor sees it,
 * full screen inside the app, under a slim "Preview — this is what others see"
 * bar whose × comes back to settings.
 *
 * ── Why a sheet and not /cv/<username>?preview=1 ─────────────
 *
 * Both would render the same PublicCVView. The difference is freshness: the
 * public route is ISR (60 s) and serves the stale copy to the first visitor
 * after the window, so an owner who has just turned "Show phone number" off
 * and opened the preview could still see their number on it, and conclude the
 * switch did not work. The backend drops its own cached CV on every settings
 * change, so reading it from here is current the moment the PATCH lands. A
 * sheet also needs no flag on a public URL (nothing to reason about there),
 * and the × is just a close.
 *
 * ── Why it is identical ──────────────────────────────────────
 *
 * Same component, same data: `getPublicCVResult` is the anonymous read the
 * public page makes — plain fetch, no JWT, no actor — so the payload is the
 * logged-out one, with every switched-off section already absent and the
 * phone only when the owner allowed it. A private profile or a switched-off
 * CV answers the same 404 and shows the same "This CV isn't available".
 * The only differences are the host's chrome: this bar, and the --cv-* insets
 * that drop the public page's nav offsets.
 *
 * Reading it the anonymous way does count as one view (the server dedupes
 * per IP for half an hour), the same as the owner opening their own link.
 *
 * ── Overlay rules ────────────────────────────────────────────
 *
 * Portalled, FadeTransition rise={false} like the other full-screen layers,
 * counted scroll lock, a history entry (the phone's back closes it), the bars
 * covered, playback suspended. Links inside go through `navigateAway`, so
 * "View full profile" leaves no dead overlay entry behind. "Save as PDF"
 * prints the preview alone through the global `[data-print-root]` rule.
 */

import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from "react"
import { Icon } from "@iconify/react"
import { useQuery } from "@tanstack/react-query"

import { CVSkeleton } from "@/features/profile/components/ProfileSkeleton/ProfileSkeleton"
import { FadeTransition, OverlayPresence } from "@/shared/components/ui/Overlay"
import Portal from "@/shared/components/ui/Portal/Portal"
import { useBackToClose } from "@/shared/hooks/useBackToClose"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useHtmlFlag } from "@/shared/hooks/useHtmlFlag"
import { useSuspendPlayback } from "@/shared/media/playback"
import { returnFocus } from "@/shared/services/focusReturn"
import { cvUrl, getPublicCVResult } from "../../services/cv.api"
import PublicCVView from "../PublicCVView/PublicCVView"
import styles from "./CVPreviewSheet.module.css"

interface CVPreviewSheetProps {
  open: boolean
  onClose: () => void
  username: string
}

function CVPreviewInner({ onClose, username }: Omit<CVPreviewSheetProps, "open">) {
  const titleId = useId()
  const rootRef = useRef<HTMLDivElement>(null)

  useBodyScrollLock()
  useSuspendPlayback()
  useHtmlFlag("chrome-covered")
  const { requestClose, navigateAway } = useBackToClose(onClose)

  // Read fresh on every open, never from cache: the point is to see the
  // switch that was just flipped.
  const { data: result, isPending, isFetching, refetch } = useQuery({
    queryKey: ["cv", "preview", username],
    queryFn: () => getPublicCVResult(username),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    rootRef.current?.focus({ preventScroll: true })
    return () => returnFocus(previouslyFocused)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      // The QR or Contact sheet on top owns this Esc; only the top-most
      // dialog closes.
      const dialogs = document.querySelectorAll('[aria-modal="true"]')
      if (dialogs[dialogs.length - 1] !== rootRef.current) return
      requestClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [requestClose])

  // In-app links on the CV ("View full profile on Goatza", the unavailable
  // state's profile link) leave through navigateAway, which pops this
  // overlay's history entry before pushing — otherwise back from the profile
  // would land on an entry for a preview that no longer exists. Capture phase,
  // so next/link never sees the click. Portalled sheets opened from the CV
  // bubble through here too (React events follow the tree); their links are
  // tel:/https: and pass untouched.
  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.button !== 0) return
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const anchor = (e.target as HTMLElement).closest("a")
    if (!anchor || anchor.target === "_blank") return
    const href = anchor.getAttribute("href")
    if (!href || !href.startsWith("/") || href.startsWith("//")) return
    e.preventDefault()
    e.stopPropagation()
    navigateAway(href)
  }

  let content: ReactNode
  if (isPending) {
    content = <CVSkeleton />
  } else if (result?.status === "ok") {
    content = <PublicCVView username={username} cv={result.data} url={cvUrl(username)} />
  } else if (result?.status === "not_found") {
    // Exactly what a visitor gets: the same screen, the same words.
    content = <PublicCVView username={username} cv={null} url={cvUrl(username)} />
  } else {
    // We never reached the API. Not the visitor's "isn't available" — that
    // would tell the owner their CV is off when it may be fine.
    content = (
      <div className={styles.state} role="alert">
        <Icon icon="mdi:wifi-off" width={28} height={28} aria-hidden="true" />
        <p className={styles.stateText}>
          Couldn&apos;t load the preview. Check your connection and try again.
        </p>
        <button
          type="button"
          className={styles.retry}
          onClick={() => refetch()}
          disabled={isFetching}
        >
          {isFetching ? "Trying…" : "Try again"}
        </button>
      </div>
    )
  }

  return (
    <Portal>
      <FadeTransition
        rise={false}
        ref={rootRef}
        className={styles.root}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-print-root=""
        onClickCapture={onClickCapture}
      >
        <div className={styles.bar} data-print-hide="">
          <p id={titleId} className={styles.barTitle}>
            <Icon icon="mdi:eye-outline" width={17} height={17} aria-hidden="true" />
            <span>Preview — this is what others see</span>
          </p>
          <button
            type="button"
            className={styles.close}
            onClick={requestClose}
            aria-label="Close preview"
          >
            <Icon icon="mdi:close" width={22} height={22} />
          </button>
        </div>

        <div className={styles.body}>{content}</div>
      </FadeTransition>
    </Portal>
  )
}

export default function CVPreviewSheet({ open, ...rest }: CVPreviewSheetProps) {
  // OverlayPresence keeps the preview mounted while it fades away.
  return (
    <OverlayPresence>
      {open && <CVPreviewInner {...rest} />}
    </OverlayPresence>
  )
}
