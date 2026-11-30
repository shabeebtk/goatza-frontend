/**
 * Where Promoted items go among organic results. Pure, so the placing is
 * tested without rendering. The organic results are never touched: the same
 * posts, in the same order, deduped exactly as before (first occurrence wins).
 */

import type { Post } from "@/features/posts/services/posts.api"

import type { BoostTargetType, PromotedFeedItem, PromotedItem } from "./types"

export type FeedRow =
  | { kind: "post"; key: string; post: Post }
  | { kind: "promoted"; key: string; promo: PromotedFeedItem }

type FeedPage = { results: Post[]; promoted?: PromotedFeedItem[] | null }

/**
 * The feed's rows: each page's posts (deduped across pages) with that page's
 * promoted item inserted at its `position` (clamped to the page). Keys stay
 * unique across pages: a promoted row is `promoted:<page>:<boost>`.
 */
export function feedRows(pages: FeedPage[]): FeedRow[] {
  const seen = new Set<string>()
  const rows: FeedRow[] = []
  pages.forEach((page, pageIndex) => {
    const pageRows: FeedRow[] = []
    for (const post of page.results) {
      if (seen.has(post.id)) continue
      seen.add(post.id)
      pageRows.push({ kind: "post", key: post.id, post })
    }
    const promos = [...(page.promoted ?? [])].sort((a, b) => a.position - b.position)
    promos.forEach((promo, index) => {
      const at = Math.min(Math.max(0, promo.position + index), pageRows.length)
      pageRows.splice(at, 0, {
        kind: "promoted",
        key: `promoted:${pageIndex}:${promo.boost_id}`,
        promo,
      })
    })
    rows.push(...pageRows)
  })
  return rows
}

// ── Cache updates reach the Promoted entries ──────────────────
//
// A Promoted card is drawn from its query's own data (`promoted[i].item` of a
// feed page, `promoted` of the Discover object), so a like, a save or an edit
// has to be applied there too, or the card never moves. These keep every
// reference that did not change, so memoised cards don't re-render.

/**
 * `fn` over the items of `type` in a promoted list. `fn` returns the item
 * itself (unchanged), a new item, or null to drop the entry. Nothing changed →
 * the same array back (and `null` / `undefined` as they were).
 */
export function mapPromotedItems<E extends PromotedItem, T>(
  promoted: E[] | null | undefined,
  type: BoostTargetType,
  fn: (item: T) => T | null
): E[] | null | undefined {
  if (!Array.isArray(promoted)) return promoted
  let changed = false
  const next: E[] = []
  for (const entry of promoted) {
    if (entry.type !== type) {
      next.push(entry)
      continue
    }
    const item = entry.item as T
    const mapped = fn(item)
    if (mapped === item) {
      next.push(entry)
      continue
    }
    changed = true
    if (mapped !== null) next.push({ ...entry, item: mapped })
  }
  return changed ? next : promoted
}

type PagesWithPromoted = { pages: { promoted?: PromotedItem[] | null }[] }

/**
 * `mapPromotedItems` over every page of an infinite query (the home feed's).
 * A page whose promoted items did not change, and the whole data when none
 * did, come back as they were.
 */
export function mapPromotedInPages<D extends PagesWithPromoted, T>(
  old: D | undefined,
  type: BoostTargetType,
  fn: (item: T) => T | null
): D | undefined {
  if (!old?.pages) return old
  let changed = false
  const pages = old.pages.map((page) => {
    const promoted = mapPromotedItems(page.promoted, type, fn)
    if (promoted === page.promoted) return page
    changed = true
    return { ...page, promoted }
  })
  return changed ? ({ ...old, pages } as D) : old
}

/**
 * The account a promoted entry belongs to: a post's author, a trial's club,
 * the page's organization, the profile's person. A block drops them all.
 */
export function promotedOwnerId(entry: PromotedItem): string | undefined {
  const item = entry.item as {
    id?: string
    author?: { id?: string } | null
    organization?: { id?: string } | null
  } | null
  if (!item) return undefined
  switch (entry.type) {
    case "post":
      return item.author?.id
    case "trial":
      return item.organization?.id
    default:
      return item.id
  }
}

/**
 * Every page's promoted entries minus the ones `ownerId` owns (a block, for
 * every type). Unchanged pages, and `old` when nothing changed, come back as
 * they were.
 */
export function dropPromotedOwnedBy<D extends PagesWithPromoted>(
  old: D | undefined,
  ownerId: string
): D | undefined {
  if (!old?.pages) return old
  let changed = false
  const pages = old.pages.map((page) => {
    if (!Array.isArray(page.promoted)) return page
    const kept = page.promoted.filter((entry) => promotedOwnerId(entry) !== ownerId)
    if (kept.length === page.promoted.length) return page
    changed = true
    return { ...page, promoted: kept }
  })
  return changed ? ({ ...old, pages } as D) : old
}

/** A first page's promoted items, at most `limit`, or none. */
export function firstPagePromoted<T = unknown>(
  pages: { promoted?: PromotedItem<T>[] | null }[] | undefined,
  limit = 2
): PromotedItem<T>[] {
  return (pages?.[0]?.promoted ?? []).slice(0, limit)
}
