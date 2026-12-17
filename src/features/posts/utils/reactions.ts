import { loadIcons } from "@iconify/react"
import type { ReactionType } from "@/features/posts/services/posts.api"

// ── Reaction definitions ──────────────────────────────────────
// Each reaction has ONE canonical icon, used everywhere: the like button, the
// picker, the stats row's bubbles and the reactions list. They are
// Microsoft's Fluent 3D emoji (the Iconify `fluent-emoji` set, fetched by
// @iconify/react like every other icon), so they carry their own colours and
// ignore `color`. `color` is the reaction's accent: the active button's label.
//
// The types are the server's and never change here; only the look does.

export interface ReactionMeta {
  type:  ReactionType
  icon:  string
  label: string
  color: string
}

export const REACTIONS: ReactionMeta[] = [
  {
    type:  "like",
    icon:  "fluent-emoji:high-voltage",
    label: "Like",
    color: "var(--color-brand)",
  },
  {
    type:  "fire",
    icon:  "fluent-emoji:fire",
    label: "Fire",
    color: "#FF5E00",
  },
  {
    type:  "respect",
    icon:  "fluent-emoji:clapping-hands",
    label: "Respect",
    color: "#FFC83D",
  },
  {
    type:  "funny",
    icon:  "fluent-emoji:face-with-tears-of-joy",
    label: "Funny",
    color: "#FFC83D",
  },
]

export const DEFAULT_REACTION = REACTIONS[0]

/** A reaction's definition by type; an unknown type reads as Like. */
export function reactionMeta(type: string | null | undefined): ReactionMeta {
  return REACTIONS.find((r) => r.type === type) ?? DEFAULT_REACTION
}

/** Icon + colour by type, for the stats row's bubbles. */
export const REACTION_META: Record<string, { icon: string; color: string }> =
  Object.fromEntries(REACTIONS.map((r) => [r.type, { icon: r.icon, color: r.color }]))

/** The (up to) three most-used reactions on a post, most used first. */
export function getTopReactions(
  breakdown: Record<string, number> | undefined
): { type: string; icon: string; color: string }[] {
  if (!breakdown) return []
  return Object.entries(breakdown)
    .filter(([, count]) => count > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([type]) => ({
      type,
      ...(REACTION_META[type] ?? { icon: DEFAULT_REACTION.icon, color: DEFAULT_REACTION.color }),
    }))
}

// ── Pre-loading ───────────────────────────────────────────────
// @iconify/react fetches an icon's data the first time something renders it.
// The picker is the first thing that renders three of these four, so without
// this it would open on empty boxes that fill in a moment later. One request
// for all four, once per page load; after it they are in Iconify's own cache
// (memory + localStorage) and render at once everywhere.

let preloaded = false

export function preloadReactionIcons(): void {
  if (preloaded) return
  preloaded = true
  try {
    loadIcons(REACTIONS.map((r) => r.icon))
  } catch {
    // Best effort: the icons still load on demand when shown. Never let a
    // preload take a post card down with it.
  }
}
