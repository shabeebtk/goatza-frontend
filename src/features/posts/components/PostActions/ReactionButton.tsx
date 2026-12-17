"use client"

/**
 * ReactionButton — the like button and its reaction picker.
 *
 * Like behaviour:
 *   Desktop: hover the like button → the picker appears after 400ms (only on
 *            a real hover device: `(hover: hover) and (pointer: fine)`)
 *            single click → like/unlike with current reaction type
 *   Mobile:  single tap → like/unlike immediately (no picker on tap)
 *            long-press (600ms) → the picker, for choosing a reaction
 *
 * Extracted from PostActions so the full-screen viewer's rail (phone) and
 * panel (desktop) share ONE implementation of the timers, the long-press /
 * click de-dupe, the isPending guard and the public-view login wall — those
 * are exactly the parts that drift when copied.
 *
 * `variant` only changes the look; `pickerPlacement` decides where the
 * picker opens so it stays on screen (a rail on the right edge opens it to
 * the left).
 *
 * Motion, kept small and calm: the picker's emoji rise in one after another
 * (30 ms apart, 180 ms each) and the pill fades out when it closes; choosing a
 * reaction pops the button's emoji (0.6 → 1.2 → 1, 300 ms) and lets a copy
 * float up 24 px and fade (600 ms); un-reacting is a quick shrink. Only the
 * reader's own tap animates — a reaction that arrives with the data (a
 * refetch, another tab) just shows. Reduced motion: none of it, an instant
 * swap.
 */

import { useState, useRef, useCallback, useEffect } from "react"
import { Icon } from "@iconify/react"
import { LazyMotion, domAnimation, m, useReducedMotion, type Variants } from "motion/react"
import { useToggleLike } from "@/features/posts/hooks/usePostMutations"
import type { Post, ReactionType, FetchPostsParams } from "@/features/posts/services/posts.api"
import { fmtCount } from "@/features/posts/utils/format"
import { REACTIONS, preloadReactionIcons, reactionMeta } from "@/features/posts/utils/reactions"
import { usePublicProfile } from "@/features/profile/context/PublicProfileContext"
import { FadeTransition, OverlayPresence } from "@/shared/components/ui/Overlay"
import { EASE_OUT } from "@/shared/components/ui/Overlay/overlayMotion"
import barStyles from "./PostActions.module.css"
import styles from "./ReactionButton.module.css"

export type ReactionButtonVariant = "bar" | "rail" | "panel"
export type ReactionPickerPlacement = "above" | "left"

/** Hover-to-open is for a mouse, never for a finger that also reports hover. */
const HOVER_DEVICE = "(hover: hover) and (pointer: fine)"

/** Emoji size in the picker, px. */
const PICKER_EMOJI = 32

// ── Reaction picker ───────────────────────────────────────────

// Each emoji rises in after the one before it. `custom` is its index.
const PICKER_ITEM: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.6 },
  shown: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { delay: i * 0.03, duration: 0.18, ease: EASE_OUT },
  }),
}

function ReactionPicker({
  placement,
  onSelect,
  onMouseEnter,
  onMouseLeave,
}: {
  placement:    ReactionPickerPlacement
  onSelect:     (type: ReactionType) => void
  onMouseEnter: () => void
  onMouseLeave: () => void
}) {
  const reduced = useReducedMotion() === true
  // The emoji being pressed, hovered or focused: it grows and shows its
  // label. Driven from pointer events rather than :hover / :active, which a
  // phone only half honours, so a press shows the label on every device.
  const [hot, setHot] = useState<ReactionType | null>(null)

  return (
    // Plain positioning box: its CSS transform centres it, and motion owns
    // the transform of the pill inside it.
    <div
      className={`${styles.pickerAnchor} ${placement === "left" ? styles.pickerLeft : styles.pickerAbove}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <FadeTransition className={styles.picker} role="menu" aria-label="Choose reaction">
        {REACTIONS.map((r, i) => (
          <m.button
            key={r.type}
            type="button"
            role="menuitem"
            aria-label={r.label}
            className={styles.pickerItem}
            data-hot={hot === r.type ? "" : undefined}
            custom={i}
            variants={PICKER_ITEM}
            initial={reduced ? false : "hidden"}
            animate="shown"
            onClick={() => onSelect(r.type)}
            onPointerEnter={() => setHot(r.type)}
            onPointerDown={() => setHot(r.type)}
            onPointerLeave={() => setHot((h) => (h === r.type ? null : h))}
            onPointerCancel={() => setHot(null)}
            onFocus={() => setHot(r.type)}
            onBlur={() => setHot((h) => (h === r.type ? null : h))}
          >
            <span className={styles.pickerLabel} aria-hidden="true">{r.label}</span>
            <span className={styles.pickerEmoji}>
              <Icon icon={r.icon} width={PICKER_EMOJI} height={PICKER_EMOJI} aria-hidden />
            </span>
          </m.button>
        ))}
      </FadeTransition>
    </div>
  )
}

// ── Per-variant class names ───────────────────────────────────
// "bar" reuses PostActions' own classes so it is pixel-identical to the
// Comment and Share buttons beside it.

const VARIANT_CLASSES: Record<
  ReactionButtonVariant,
  { btn: string; btnActive: string; icon: string; label: string; iconSize: number }
> = {
  bar:   { btn: barStyles.actionBtn, btnActive: barStyles.actionBtnActive, icon: barStyles.actionIcon, label: barStyles.actionLabel, iconSize: 20 },
  rail:  { btn: styles.railBtn,      btnActive: styles.railBtnActive,      icon: styles.railIcon,      label: styles.railLabel,      iconSize: 28 },
  panel: { btn: styles.panelBtn,     btnActive: styles.panelBtnActive,     icon: styles.panelIcon,     label: styles.panelLabel,     iconSize: 24 },
}

/** What the reader's last tap did to the button, for its one-off animation. */
type Pop = { id: number; kind: "react" | "unreact" }
type Float = { id: number; icon: string }

// ── ReactionButton ────────────────────────────────────────────

interface ReactionButtonProps {
  post:             Post
  queryParams:      FetchPostsParams
  variant?:         ReactionButtonVariant
  pickerPlacement?: ReactionPickerPlacement
}

export default function ReactionButton({
  post,
  queryParams,
  variant = "bar",
  pickerPlacement = "above",
}: ReactionButtonProps) {
  const mutation  = useToggleLike(queryParams)
  const isPending = mutation.isPending
  const reduced   = useReducedMotion() === true

  // Non-null only on a public profile viewed logged out. Every action below
  // routes through the wall instead of firing an authenticated mutation — the
  // button stays visible on purpose, because a post with no affordances reads
  // as broken and converts nobody.
  const publicView = usePublicProfile()

  const [popoverVisible, setPopoverVisible] = useState(false)
  const [pop, setPop]     = useState<Pop | null>(null)
  const [float, setFloat] = useState<Float | null>(null)
  const animId = useRef(0)

  // Timers
  const hoverOpenTimer  = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressTimer  = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didLongPress    = useRef(false)

  // Hover device detection (once on mount). Touch screens that also report
  // hover (some Android tablets, a stylus) open by long-press only.
  const canHover = useRef(false)
  useEffect(() => {
    canHover.current = window.matchMedia(HOVER_DEVICE).matches
    // Usually done already by the feed; this covers a viewer or a profile
    // opened directly. Once per page load either way.
    preloadReactionIcons()
  }, [])

  const clearAllTimers = useCallback(() => {
    if (hoverOpenTimer.current)  clearTimeout(hoverOpenTimer.current)
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current)
    if (longPressTimer.current)  clearTimeout(longPressTimer.current)
  }, [])

  // ── Derived reaction state ────────────────────────────────────
  const isReacted    = post.reaction?.is_reacted ?? false
  const reactionType = post.reaction?.type as ReactionType | undefined
  const activeReact  = reactionMeta(reactionType)

  // Not reacted: the outline bolt in the muted grey of the bar.
  // Reacted:     the reaction's emoji, its label in the reaction's colour.
  const likeIcon  = isReacted ? activeReact.icon : "mdi:lightning-bolt-outline"
  const likeLabel = isReacted ? activeReact.label : "Like"
  const likeColor = isReacted ? activeReact.color : undefined

  // ── Core action ───────────────────────────────────────────────
  const triggerReact = useCallback((type: ReactionType) => {
    if (publicView) {
      publicView.openLoginWall("react to posts from")
      setPopoverVisible(false)
      return
    }
    if (isPending) return

    // The same rule the optimistic update applies: the reaction already on
    // the post, again, takes it off; anything else puts `type` on. Worked out
    // here because the cache only changes a tick later (after onMutate's
    // await), and the animation must start with the tap.
    const willReact = !(isReacted && reactionType === type)
    if (!reduced) {
      const id = ++animId.current
      setPop({ id, kind: willReact ? "react" : "unreact" })
      setFloat(willReact ? { id, icon: reactionMeta(type).icon } : null)
    }

    mutation.mutate({ post_id: post.id, type })
    setPopoverVisible(false)
  }, [publicView, isPending, isReacted, reactionType, reduced, mutation, post.id])

  // ── Desktop hover handlers ────────────────────────────────────
  const onMouseEnterBtn = () => {
    if (!canHover.current) return
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current)
    hoverOpenTimer.current = setTimeout(() => setPopoverVisible(true), 400)
  }

  const onMouseLeaveBtn = () => {
    if (!canHover.current) return
    if (hoverOpenTimer.current) clearTimeout(hoverOpenTimer.current)
    hoverCloseTimer.current = setTimeout(() => setPopoverVisible(false), 300)
  }

  const onPopoverMouseEnter = () => {
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current)
  }

  const onPopoverMouseLeave = () => {
    if (!canHover.current) return
    hoverCloseTimer.current = setTimeout(() => setPopoverVisible(false), 200)
  }

  // Mobile touch handlers (ONLY for detecting long press)
  const onTouchStart = () => {
    didLongPress.current = false
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true
      setPopoverVisible(true)
    }, 600)
  }

  const onTouchEnd = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current)
    // We intentionally let the browser fire the synthesized onClick event
    // for a tap. We don't triggerReact here to prevent double-firing!
    // Except if the popover opened, we don't want the click to do anything.
  }

  const onTouchCancel = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current)
  }

  // Desktop click AND mobile tap handler
  const onClickBtn = (e: React.MouseEvent) => {
    if (didLongPress.current) {
       // if we just did a long press, the popover opened.
       // We ignore this click — and keep it from reaching the document's
       // outside-click listener, which would close the picker it just opened.
       didLongPress.current = false
       e.stopPropagation()
       return
    }
    clearAllTimers()
    setPopoverVisible(false)
    triggerReact(isReacted && reactionType ? reactionType : "like")
  }

  // ── Close popover on outside click ───────────────────────────
  useEffect(() => {
    if (!popoverVisible) return
    const handler = () => setPopoverVisible(false)
    document.addEventListener("click", handler)
    return () => document.removeEventListener("click", handler)
  }, [popoverVisible])

  const cls = VARIANT_CLASSES[variant]

  // The pop restarts on every tap (a new key remounts it from its first
  // frame); without one the icon just sits there.
  const popMotion = !pop || reduced
    ? { initial: false as const }
    : pop.kind === "react"
      ? {
          initial: { scale: 0.6 },
          animate: { scale: [0.6, 1.2, 1] },
          transition: { duration: 0.3, times: [0, 0.55, 1], ease: EASE_OUT },
        }
      : {
          initial: { scale: 1 },
          animate: { scale: [1, 0.72, 1] },
          transition: { duration: 0.18, ease: EASE_OUT },
        }

  return (
    <LazyMotion features={domAnimation}>
      <div className={styles.wrap}>
        <OverlayPresence>
          {popoverVisible && (
            <ReactionPicker
              key="picker"
              placement={pickerPlacement}
              onSelect={triggerReact}
              onMouseEnter={onPopoverMouseEnter}
              onMouseLeave={onPopoverMouseLeave}
            />
          )}
        </OverlayPresence>

        {/* Not `disabled` while the request runs: that dims the button to
            40% right through the pop. triggerReact ignores taps meanwhile. */}
        <button
          type="button"
          className={`${cls.btn} ${isReacted ? cls.btnActive : ""}`}
          style={isReacted ? { color: likeColor } as React.CSSProperties : undefined}
          aria-pressed={isReacted}
          aria-label={isReacted ? `Reacted: ${likeLabel}` : "Like"}
          onMouseEnter={onMouseEnterBtn}
          onMouseLeave={onMouseLeaveBtn}
          onClick={onClickBtn}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchCancel}
        >
          {/* One icon: the reaction's emoji when reacted, the outline bolt
              when not. The float is a copy of the chosen emoji that drifts
              up out of it. */}
          <span
            className={cls.icon}
            style={isReacted ? { color: likeColor } as React.CSSProperties : undefined}
          >
            <span className={styles.iconStage}>
              <m.span key={pop?.id ?? 0} className={styles.iconPop} {...popMotion}>
                <Icon icon={likeIcon} width={cls.iconSize} height={cls.iconSize} />
              </m.span>
              {float && (
                <m.span
                  key={float.id}
                  className={styles.iconFloat}
                  aria-hidden="true"
                  initial={{ opacity: 1, y: 0, scale: 1 }}
                  animate={{ opacity: 0, y: -24, scale: 1.1 }}
                  transition={{ duration: 0.6, ease: EASE_OUT }}
                  onAnimationComplete={() =>
                    setFloat((f) => (f?.id === float.id ? null : f))
                  }
                >
                  <Icon icon={float.icon} width={cls.iconSize} height={cls.iconSize} />
                </m.span>
              )}
            </span>
          </span>
          {/* The rail shows the count under the icon (reels-style); the bar and
              panel name the reaction. */}
          <span className={cls.label}>
            {variant === "rail" ? fmtCount(post.likes_count) : likeLabel}
          </span>
        </button>
      </div>
    </LazyMotion>
  )
}
