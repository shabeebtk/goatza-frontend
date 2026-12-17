"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import {
  BackdropTransition,
  FadeTransition,
  OverlayPresence,
} from "@/shared/components/ui/Overlay"
import { Icon } from "@iconify/react"
import styles from "./MessageActions.module.css"

/** Hold this long on touch before the menu opens. */
const LONG_PRESS_MS = 450
/** Movement past this many px is a scroll, not a press. */
const MOVE_TOLERANCE_PX = 10
/** Keep the menu this far from the viewport edges. */
const VIEWPORT_MARGIN = 8
/** Gap between the anchor point and the menu. */
const ANCHOR_GAP = 10
/** First-paint estimates, corrected by measurement before the browser paints. */
const MENU_W = 200
const MENU_H = 108

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect

interface MessageActionsProps {
  /** Rendered message row. */
  children: React.ReactNode
  /** Own messages align their menu right, like the bubble. */
  isMine: boolean
  /** Own, settled message — gates Delete only. */
  canDelete: boolean
  onDelete: () => void
  /** Text to copy, when the message has a body worth copying. */
  copyText?: string
  /**
   * Someone ELSE's message, settled — gates Report. The exact complement of
   * canDelete, which is why the menu can no longer key its existence off
   * canDelete alone.
   */
  canReport?: boolean
  onReport?: () => void
}

export default function MessageActions({
  children,
  isMine,
  canDelete,
  onDelete,
  copyText,
  canReport = false,
  onReport,
}: MessageActionsProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef(0)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  /** Where the menu is anchored: the finger, or the ⋯ button. */
  const pointRef = useRef<{ x: number; y: number } | null>(null)
  const [open, setOpen] = useState(false)
  /**
   * The delete confirmation, which is NOT part of the menu.
   *
   * It used to be a second face of this little anchored popup — two lines and
   * two buttons squeezed into a 200px box pinned to wherever the finger
   * happened to be. Deleting a message for everyone is not a 200px decision,
   * and at the edge of the screen the box had nowhere to grow. So the menu
   * closes and the shared ConfirmDialog takes the middle of the screen (a
   * bottom sheet on a phone), where the question is legible and the two
   * answers are full-size targets.
   */
  const [confirming, setConfirming] = useState(false)
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null)

  const canReportHere = canReport && Boolean(onReport)
  const hasActions = canDelete || canReportHere || Boolean(copyText)

  // Closes the MENU only. The confirmation outlives it on purpose: pressing
  // Delete closes this and asks in the middle of the screen.
  const closeMenu = useCallback(() => {
    setOpen(false)
    // Drop the position too — the next open must be measured afresh, never
    // flash at the previous message's coordinates.
    setAnchor(null)
    pointRef.current = null
  }, [])

  /**
   * Place the menu next to the anchor POINT, not the message row.
   *
   * Anchoring to the row can't work: rows are full-width, and a tall one (a
   * photo, a video, a shared card) leaves room neither below nor above, so the
   * menu ended up clamped to the top of the screen, nowhere near the message.
   * A point always has a good side — and the menu opens toward the middle of
   * the screen, so it never runs off an edge.
   */
  const place = useCallback(() => {
    const p = pointRef.current
    if (!p) return
    const el = menuRef.current
    // Measured once rendered; the estimates only cover the very first frame.
    const w = el?.offsetWidth || MENU_W
    const h = el?.offsetHeight || MENU_H
    const m = VIEWPORT_MARGIN

    // Open away from the nearer edge.
    let left = p.x < window.innerWidth / 2 ? p.x : p.x - w
    left = Math.max(m, Math.min(left, window.innerWidth - w - m))

    let top = p.y + ANCHOR_GAP
    if (top + h > window.innerHeight - m) top = p.y - h - ANCHOR_GAP
    top = Math.max(m, Math.min(top, window.innerHeight - h - m))

    setAnchor({ top, left })
  }, [])

  const openAt = useCallback(
    (x: number, y: number) => {
      pointRef.current = { x, y }
      setOpen(true)
    },
    []
  )

  // Re-measure before paint, on open. The menu has one height now — the
  // confirmation is its own dialog, not a taller second face of this box.
  useIsoLayoutEffect(() => {
    if (!open) return
    place()
  }, [open, place])

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = 0
    }
    startRef.current = null
  }, [])

  // ── Long press (touch only — a mouse uses the ⋯ button) ──────
  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!hasActions || e.pointerType === "mouse") return
      const { clientX, clientY } = e
      startRef.current = { x: clientX, y: clientY }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = 0
        if (navigator.vibrate) navigator.vibrate(12)
        // Anchored to the finger — the menu appears where the user is looking.
        openAt(clientX, clientY)
      }, LONG_PRESS_MS)
    },
    [hasActions, openAt]
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const start = startRef.current
      if (!start || !timerRef.current) return
      if (
        Math.abs(e.clientX - start.x) > MOVE_TOLERANCE_PX ||
        Math.abs(e.clientY - start.y) > MOVE_TOLERANCE_PX
      ) {
        clearTimer()   // the user is scrolling
      }
    },
    [clearTimer]
  )

  useEffect(() => clearTimer, [clearTimer])

  /**
   * NOTHING GETS SELECTED UNDER A HELD FINGER.
   *
   * The CSS already refuses selection on a touch device, but a trackpad or a
   * stylus can still start one mid-press, and Safari begins a selection
   * BEFORE the press timer is up. A started selection raises the Copy / Look
   * Up bar, which is the second menu this component exists to avoid.
   *
   * Native rather than React's onSelectStart: the event must be cancellable
   * on the wrapper itself, and this is the one place in the file that needs
   * a listener React does not type consistently across versions.
   */
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onSelectStart = (e: Event) => {
      // Only while a press is being held, or while our menu is up — an
      // ordinary click-and-drag with no press in flight is left alone.
      if (timerRef.current || open) e.preventDefault()
    }
    el.addEventListener("selectstart", onSelectStart)
    return () => el.removeEventListener("selectstart", onSelectStart)
  }, [open])

  // Close on Escape, and on scroll/resize (the anchor would be stale).
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeMenu() }
    document.addEventListener("keydown", onKey)
    window.addEventListener("resize", closeMenu)
    window.addEventListener("scroll", closeMenu, true)
    return () => {
      document.removeEventListener("keydown", onKey)
      window.removeEventListener("resize", closeMenu)
      window.removeEventListener("scroll", closeMenu, true)
    }
  }, [open, closeMenu])

  const handleCopy = useCallback(async () => {
    if (!copyText) return
    try {
      await navigator.clipboard.writeText(copyText)
    } catch {
      /* clipboard blocked — nothing useful to say */
    }
    closeMenu()
  }, [copyText, closeMenu])

  const handleDelete = useCallback(() => {
    setConfirming(false)
    onDelete()
  }, [onDelete])

  // Close FIRST, then ask — the same order Report uses, and for the same
  // reason: two overlays must never share a backdrop tap.
  const askDelete = useCallback(() => {
    closeMenu()
    setConfirming(true)
  }, [closeMenu])

  // Close FIRST, then open the sheet: this menu is a portal positioned at the
  // press point, and leaving it up behind a modal sheet leaves two overlays
  // fighting for the same backdrop tap.
  const handleReport = useCallback(() => {
    closeMenu()
    onReport?.()
  }, [onReport, closeMenu])

  return (
    <div
      ref={wrapRef}
      className={`${styles.wrap} ${open ? styles.wrapActive : ""}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onContextMenu={(e) => {
        // UNCONDITIONAL. A long press fires the native context menu on the
        // press itself — before our own menu is up — so a guard on `open`
        // was always one beat too late and let the browser's menu through
        // first. Inside this wrapper the long press belongs to us.
        e.preventDefault()
      }}
    >
      {children}

      {hasActions && (
        <button
          type="button"
          className={`${styles.dots} ${isMine ? styles.dotsMine : styles.dotsTheirs}`}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            openAt(r.left + r.width / 2, r.bottom)
          }}
          aria-label="Message options"
          aria-haspopup="menu"
          aria-expanded={open}
        >
          <Icon icon="mdi:dots-horizontal" width={16} height={16} />
        </button>
      )}

      {/* Fades out before it unmounts. The exiting menu keeps the position
          it was shown at (motion holds on to the last element), even though
          closeMenu has already dropped the anchor for the next open. */}
      <OverlayPresence>
        {open && (
          <ActionsMenu
            menuRef={menuRef}
            anchor={anchor}
            onClose={closeMenu}
            onCopy={copyText ? handleCopy : undefined}
            onReport={canReportHere ? handleReport : undefined}
            onDelete={canDelete ? askDelete : undefined}
          />
        )}
      </OverlayPresence>

      {/* Centred on desktop, a bottom sheet on a phone — and it portals
          itself, so it is not inside the anchored popup's box. */}
      <ConfirmDialog
        open={confirming}
        title="Delete message?"
        message="This removes it for everyone in this chat. It can't be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={handleDelete}
        onCancel={() => setConfirming(false)}
      />
    </div>
  )
}

/**
 * The anchored menu itself, portalled. Its own component so it can stay
 * mounted while it fades out (a portal is not an element OverlayPresence can
 * hold on to), and so the scroll lock is released only once it has gone.
 */
function ActionsMenu({
  menuRef,
  anchor,
  onClose,
  onCopy,
  onReport,
  onDelete,
}: {
  menuRef: React.RefObject<HTMLDivElement | null>
  anchor: { top: number; left: number } | null
  onClose: () => void
  onCopy?: () => void
  onReport?: () => void
  onDelete?: () => void
}) {
  // Anchored to a point on screen: the list must not scroll away under it
  // (a mouse wheel still closes it — see the scroll listener above).
  useBodyScrollLock()

  return createPortal(
    <>
      <BackdropTransition kind="popover" className={styles.backdrop} onClick={onClose} />
      <FadeTransition
        ref={menuRef}
        className={styles.menu}
        // Hidden for the one frame before it is measured and placed, so it
        // can never flash at the wrong spot.
        style={
          anchor
            ? { top: anchor.top, left: anchor.left }
            : { top: 0, left: 0, visibility: "hidden" }
        }
        role="menu"
      >
        {onCopy && (
          <button
            type="button"
            className={styles.item}
            onClick={onCopy}
            role="menuitem"
          >
            <Icon icon="mdi:content-copy" width={17} height={17} />
            Copy
          </button>
        )}

        {onReport && (
          <button
            type="button"
            className={`${styles.item} ${styles.itemDanger}`}
            onClick={onReport}
            role="menuitem"
          >
            <Icon icon="mdi:flag-outline" width={17} height={17} />
            Report message
          </button>
        )}

        {onDelete && (
          <button
            type="button"
            className={`${styles.item} ${styles.itemDanger}`}
            onClick={onDelete}
            role="menuitem"
          >
            <Icon icon="mdi:delete-outline" width={17} height={17} />
            Delete
          </button>
        )}
      </FadeTransition>
    </>,
    document.body
  )
}
