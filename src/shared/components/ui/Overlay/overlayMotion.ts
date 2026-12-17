/**
 * overlayMotion — the numbers every overlay opens and closes with.
 *
 * One place, so a sheet in training and a sheet in messages cannot drift
 * apart again the way the old per-file keyframes did (forty-odd copies of
 * "slide up 24px with a spring", each slightly different, none with an exit).
 *
 * The spec is calm on purpose: no bounce, no overshoot. Opening decelerates
 * into place (ease-out); closing accelerates away (ease-in) and is a little
 * faster than opening, because a close the reader asked for should get out of
 * the way rather than perform.
 *
 * ONLY transform and opacity are animated. Both run on the compositor, so a
 * low-end Android phone and iOS Safari keep 60 fps; anything that touches
 * layout (height, top, padding) would re-layout the page every frame.
 */

import type { Transition } from "motion/react"

/** iOS-like sheet curve: a fast start that settles softly. */
export const EASE_OPEN = [0.32, 0.72, 0, 1] as const
/** Standard ease-in for leaving. */
export const EASE_CLOSE = [0.4, 0, 1, 1] as const
/** The app's --ease-out, for small things (modals, menus). */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const

/** Seconds — motion takes seconds, not ms. */
export const OVERLAY_DURATION = {
  sheetOpen: 0.26,
  sheetClose: 0.2,
  modalOpen: 0.2,
  modalClose: 0.16,
  popover: 0.15,
  /** prefers-reduced-motion: opacity only, and short. */
  reduced: 0.12,
} as const

/** How far a menu rises as it appears, in px. */
export const POPOVER_RISE_PX = 4
/** Where a centred modal scales up from. */
export const MODAL_SCALE_FROM = 0.96

export type OverlayKind = "sheet" | "modal" | "popover"

export function openTransition(kind: OverlayKind, reduced: boolean): Transition {
  if (reduced) return { duration: OVERLAY_DURATION.reduced, ease: "linear" }
  if (kind === "sheet") return { duration: OVERLAY_DURATION.sheetOpen, ease: EASE_OPEN }
  if (kind === "modal") return { duration: OVERLAY_DURATION.modalOpen, ease: EASE_OUT }
  return { duration: OVERLAY_DURATION.popover, ease: EASE_OUT }
}

export function closeTransition(kind: OverlayKind, reduced: boolean): Transition {
  if (reduced) return { duration: OVERLAY_DURATION.reduced, ease: "linear" }
  if (kind === "sheet") return { duration: OVERLAY_DURATION.sheetClose, ease: EASE_CLOSE }
  if (kind === "modal") return { duration: OVERLAY_DURATION.modalClose, ease: EASE_CLOSE }
  return { duration: OVERLAY_DURATION.popover, ease: EASE_CLOSE }
}
