"use client"

/**
 * Overlay transitions — the ONE way a modal, sheet, dialog or menu opens and
 * closes.
 *
 * Before this every overlay had a CSS entrance keyframe and no exit at all:
 * the parent flipped `open` to false, React unmounted the tree in the same
 * commit, and the sheet vanished. Nothing felt like it closed. An exit needs
 * the element to stay in the DOM after its owner has said "gone", which is
 * exactly what motion's AnimatePresence does — so:
 *
 *   <OverlayPresence>
 *     {open && (
 *       <Portal>
 *         <Body />          ← hooks live here: scroll lock, back-to-close, focus
 *       </Portal>
 *     )}
 *   </OverlayPresence>
 *
 * and inside Body the backdrop and the panel are these components instead of
 * plain divs. AnimatePresence keeps Body mounted until every transition under
 * it has finished its exit, then unmounts it. Context crosses the portal, so
 * the panel need not be a direct child.
 *
 * What that buys, for free, in the hooks that already exist:
 *
 * - `useBodyScrollLock` releases on unmount, i.e. AFTER the exit — the page
 *   never jumps or scrolls under a sheet that is still on screen.
 * - Focus goes back to the trigger on unmount, after the exit, as before.
 * - `useBackToClose` reads `useIsPresent()`: the moment the exit starts the
 *   overlay is off the history stack (its orphan check runs then, not 200 ms
 *   later), and if the same overlay is re-opened during its exit — motion
 *   restores the SAME element rather than mounting a new one — the hook pushes
 *   a fresh entry instead of leaving an open sheet with none.
 * - While exiting, every transition here sets `pointer-events: none`, so a
 *   second tap on the backdrop or a button cannot run a close handler twice.
 *
 * Bundle: `LazyMotion` + `domAnimation` with `m.*` components (~15 kB) rather
 * than `motion.*`, which would pull in every feature (layout, drag, …).
 *
 * Transforms: motion writes an inline `transform`. A panel must not ALSO rely
 * on a CSS `transform` (e.g. `translate(-50%, -50%)` centring) — that would be
 * overwritten. Centre with flex/inset instead, or pass the offset through
 * motion's `style={{ x: "-50%" }}`, which it composes with its own.
 */

import type { ReactNode, Ref } from "react"
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m,
  useIsPresent,
  useReducedMotion,
  type HTMLMotionProps,
} from "motion/react"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import {
  MODAL_SCALE_FROM,
  POPOVER_RISE_PX,
  closeTransition,
  openTransition,
  type OverlayKind,
} from "./overlayMotion"

// ── Presence ─────────────────────────────────────────────────

export interface OverlayPresenceProps {
  children: ReactNode
  /** Runs once the last exit has finished and the content is gone. */
  onExitComplete?: () => void
  /**
   * False → the content mounted together with the page does not animate in
   * (an overlay restored on load). Default true: everything animates in.
   */
  initial?: boolean
}

/**
 * Wrap the CONDITIONAL that mounts an overlay. Its child must disappear from
 * the tree to close (`{open && …}`), never be hidden with CSS. More than one
 * child → give each a stable `key`.
 */
export function OverlayPresence({ children, onExitComplete, initial = true }: OverlayPresenceProps) {
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={initial} onExitComplete={onExitComplete}>
        {children}
      </AnimatePresence>
    </LazyMotion>
  )
}

/**
 * True while this overlay is playing its exit. For a handler that must not run
 * twice (an Escape listener that calls onClose directly, a submit).
 * Always false outside an OverlayPresence.
 */
export function useOverlayExiting(): boolean {
  return !useIsPresent()
}

// ── Shared plumbing ──────────────────────────────────────────

/** Element types a transition can render as. */
type Tag = "div" | "section" | "aside" | "form" | "nav" | "ul"

type MotionDivProps = Omit<
  HTMLMotionProps<"div">,
  "initial" | "animate" | "exit" | "transition" | "variants"
>

type TransitionProps = MotionDivProps & {
  ref?: Ref<HTMLDivElement>
  /** Render as another element. Default "div". */
  as?: Tag
}

function useReduced(): boolean {
  return useReducedMotion() === true
}

/** Inline style with pointer events off while exiting. */
function useExitStyle(style: MotionDivProps["style"]): MotionDivProps["style"] {
  const isPresent = useIsPresent()
  if (isPresent) return style
  return { ...style, pointerEvents: "none" }
}

type MotionElementProps = HTMLMotionProps<"div"> & { ref?: Ref<HTMLDivElement>; as?: Tag }

/**
 * The m.<tag> element, with its own LazyMotion.
 *
 * m.* components only animate under a LazyMotion. OverlayPresence provides
 * one, but a transition mounted without it (a call site somebody forgot, a
 * test rendering the sheet directly) would otherwise apply its `initial`
 * style — opacity 0 — and never animate: an invisible overlay. A nested
 * LazyMotion is a context provider and costs nothing; the features load once.
 */
function MotionElement({ as, ...props }: MotionElementProps) {
  // Every m.<tag> takes the same motion props; the cast keeps one prop type.
  const Comp = (as ? m[as] : m.div) as typeof m.div
  return (
    <LazyMotion features={domAnimation}>
      <Comp {...props} />
    </LazyMotion>
  )
}

// ── Backdrop ─────────────────────────────────────────────────

export type BackdropTransitionProps = TransitionProps & {
  /** Matches the panel's timing. Default "sheet". */
  kind?: OverlayKind
}

/**
 * The dim layer behind a sheet or modal: a fade, timed to its panel. When the
 * panel is a CHILD of the backdrop (the common flex-centring layout) the panel
 * fades with it, which is the intended look.
 */
export function BackdropTransition({ kind = "sheet", as, style, ...rest }: BackdropTransitionProps) {
  const reduced = useReduced()
  return (
    <MotionElement
      as={as}
      {...rest}
      style={useExitStyle(style)}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: openTransition(kind, reduced) }}
      exit={{ opacity: 0, transition: closeTransition(kind, reduced) }}
    />
  )
}

// ── Sheet ────────────────────────────────────────────────────

export type SheetTransitionProps = TransitionProps & {
  /**
   * From this viewport width (px, a min-width query) the panel is a centred
   * card, not a bottom sheet, and opens like a modal instead of sliding up —
   * pass the same breakpoint the CSS switches at (640 / 768). Omit for a
   * panel that is a bottom sheet at every width.
   */
  modalFrom?: number
  /**
   * Which edge it slides from. "bottom" (default) for bottom sheets; "right"
   * for side drawers (ApplicantDetailDrawer).
   */
  edge?: "bottom" | "right"
}

/**
 * A bottom sheet (or side drawer): slides in from its edge, out to it.
 *
 * Drag-to-dismiss: write the finger's offset to an INNER element (or to this
 * one's child), never to this element's style.transform — motion owns it. The
 * exit then starts from wherever the finger left the sheet and carries on to
 * the edge.
 */
export function SheetTransition({ modalFrom, edge = "bottom", as, style, ...rest }: SheetTransitionProps) {
  const reduced = useReduced()
  // Server snapshot is false; overlays only render on the client.
  const isModal = useMediaQuery(`(min-width: ${modalFrom ?? 100000}px)`) && modalFrom !== undefined
  const exitStyle = useExitStyle(style)

  if (reduced) {
    return (
      <MotionElement
        as={as}
        {...rest}
        style={exitStyle}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: openTransition("sheet", true) }}
        exit={{ opacity: 0, transition: closeTransition("sheet", true) }}
      />
    )
  }

  if (isModal) {
    return (
      <MotionElement
        as={as}
        {...rest}
        style={exitStyle}
        initial={{ opacity: 0, scale: MODAL_SCALE_FROM }}
        animate={{ opacity: 1, scale: 1, transition: openTransition("modal", false) }}
        exit={{ opacity: 0, scale: MODAL_SCALE_FROM, transition: closeTransition("modal", false) }}
      />
    )
  }

  const away = edge === "right" ? { x: "100%" } : { y: "100%" }
  const home = edge === "right" ? { x: 0 } : { y: 0 }
  return (
    <MotionElement
      as={as}
      {...rest}
      style={exitStyle}
      initial={away}
      animate={{ ...home, transition: openTransition("sheet", false) }}
      exit={{ ...away, transition: closeTransition("sheet", false) }}
    />
  )
}

// ── Modal ────────────────────────────────────────────────────

/** A centred dialog: fade + scale 0.96 → 1. */
export function ModalTransition({ as, style, ...rest }: TransitionProps) {
  const reduced = useReduced()
  const from = reduced ? { opacity: 0 } : { opacity: 0, scale: MODAL_SCALE_FROM }
  const to = reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }
  return (
    <MotionElement
      as={as}
      {...rest}
      style={useExitStyle(style)}
      initial={from}
      animate={{ ...to, transition: openTransition("modal", reduced) }}
      exit={{ ...from, transition: closeTransition("modal", reduced) }}
    />
  )
}

// ── Fade (menus, popovers, full-screen viewers) ──────────────

export type FadeTransitionProps = TransitionProps & {
  /**
   * Rise in by POPOVER_RISE_PX (menus, popovers — the default). False for a
   * plain fade: full-screen viewers and lightboxes, where any movement of the
   * whole screen reads as a jolt.
   */
  rise?: boolean
}

/** Menus and popovers: fade + a 4 px rise. Full-screen layers: `rise={false}`. */
export function FadeTransition({ rise = true, as, style, ...rest }: FadeTransitionProps) {
  const reduced = useReduced()
  const moves = rise && !reduced
  const from = moves ? { opacity: 0, y: POPOVER_RISE_PX } : { opacity: 0 }
  const to = moves ? { opacity: 1, y: 0 } : { opacity: 1 }
  return (
    <MotionElement
      as={as}
      {...rest}
      style={useExitStyle(style)}
      initial={from}
      animate={{ ...to, transition: openTransition("popover", reduced) }}
      exit={{ ...from, transition: closeTransition("popover", reduced) }}
    />
  )
}
