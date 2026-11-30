import { isAxiosError } from "axios"

import { getApiErrorMessage } from "@/core/api/getApiErrorMessage"
import type { UserRole } from "@/shared/constants/roles"

import {
  DEFAULT_FILTERS,
  STAGE_LABELS,
  TAGS_MAX,
  TAG_MAX_LEN,
  type EntryFilters,
  type ScoutPlayer,
  type ScoutSort,
  type ScoutStage,
} from "./types"

// ── Who ───────────────────────────────────────────────────────

export const SCOUT_ROLES: readonly string[] = ["coach", "scout"]

export function isScoutRole(role: string | null | undefined): boolean {
  return !!role && SCOUT_ROLES.includes(role)
}

/** The workspace's own route for this person: /coaching for a coach. */
export function workspaceHref(role: UserRole | string | null | undefined): string {
  return role === "coach" ? "/coaching" : "/scouting"
}

/**
 * Whether the Watch button belongs on a profile: a coach or scout acting as
 * themselves, looking at a player who is not them, signed in, not blocked.
 */
export function canShowWatch(args: {
  viewerRole: string | null | undefined
  actorType: string
  profileRole: string | null | undefined
  isMe: boolean
  isPublicView: boolean
  isBlockedByMe: boolean
}): boolean {
  return (
    isScoutRole(args.viewerRole) &&
    args.actorType === "user" &&
    args.profileRole === "player" &&
    !args.isMe &&
    !args.isPublicView &&
    !args.isBlockedByMe
  )
}

// ── Errors ────────────────────────────────────────────────────

type ScoutingErrorBody = {
  message?: string
  data?: { code?: string; errors?: Record<string, string> }
}

export function scoutingErrorCode(err: unknown): string | undefined {
  if (!isAxiosError(err)) return undefined
  return (err.response?.data as ScoutingErrorBody | undefined)?.data?.code
}

/** The sentence for a refusal: ours for a few codes, else the server's. */
export function scoutingErrorSentence(err: unknown): string {
  switch (scoutingErrorCode(err)) {
    case "switch_to_personal":
      return "Switch to your personal account to do that."
    case "not_a_scout":
      return "Scouting tools are for coaches and scouts."
    case "already_on_list":
      return "This player is already on that list."
    case "cannot_delete_default":
      return "Your first list can't be deleted. You can rename it."
    case "throttled":
      return "Too many changes at once. Try again in a little while."
    default:
      return getApiErrorMessage(err)
  }
}

// ── Display ───────────────────────────────────────────────────

/** "Midfielder · U17 · Kochi" — whatever of the three the player has. */
export function playerMeta(player: Pick<ScoutPlayer, "primary_position" | "primary_sport" | "age_group" | "city">): string {
  return [player.primary_position || player.primary_sport, player.age_group, player.city]
    .filter((part): part is string => !!part && !!part.trim())
    .join(" · ")
}

export function stageLabel(
  stage: ScoutStage,
  stages?: { key: ScoutStage; label: string }[]
): string {
  return stages?.find((item) => item.key === stage)?.label ?? STAGE_LABELS[stage] ?? stage
}

export function initialsOf(name: string | null | undefined): string {
  return (name || "?").trim().slice(0, 2).toUpperCase()
}

/** The note's first line, for the card. */
export function firstLine(note: string | null | undefined): string {
  return (note || "").split(/\r?\n/).find((line) => line.trim())?.trim() ?? ""
}

// ── Tags: the server's rules ──────────────────────────────────

/**
 * Add `raw` to `tags`: trimmed, 1–24 characters, not already there
 * (case-insensitively), at most 5. Returns the new list, or a reason.
 */
export function addTag(tags: string[], raw: string): { tags: string[]; error?: string } {
  const tag = raw.trim()
  if (!tag) return { tags }
  if (tag.length > TAG_MAX_LEN) {
    return { tags, error: `A tag is up to ${TAG_MAX_LEN} characters.` }
  }
  if (tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
    return { tags }
  }
  if (tags.length >= TAGS_MAX) {
    return { tags, error: `Use up to ${TAGS_MAX} tags.` }
  }
  return { tags: [...tags, tag] }
}

// ── Filters in the URL ────────────────────────────────────────

const STAGES = Object.keys(STAGE_LABELS) as ScoutStage[]
const SORTS: ScoutSort[] = ["added", "rating", "name"]

type Params = { get(name: string): string | null } | null | undefined

export function readFilters(params: Params): EntryFilters {
  const stage = params?.get("stage") ?? ""
  const sort = params?.get("sort") ?? ""
  const rating = Number(params?.get("min_rating"))
  return {
    stage: (STAGES as string[]).includes(stage) ? (stage as ScoutStage) : "",
    tag: (params?.get("tag") ?? "").slice(0, TAG_MAX_LEN),
    minRating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
    q: params?.get("q") ?? "",
    sort: (SORTS as string[]).includes(sort) ? (sort as ScoutSort) : "added",
  }
}

/** `list` plus the filters as a query string; defaults are left out. */
export function filtersQuery(listId: string | null, filters: EntryFilters): string {
  const params = new URLSearchParams()
  if (listId) params.set("list", listId)
  if (filters.stage) params.set("stage", filters.stage)
  if (filters.tag) params.set("tag", filters.tag)
  if (filters.minRating) params.set("min_rating", String(filters.minRating))
  if (filters.q.trim()) params.set("q", filters.q.trim())
  if (filters.sort !== DEFAULT_FILTERS.sort) params.set("sort", filters.sort)
  return params.toString()
}

export function hasActiveFilters(filters: EntryFilters): boolean {
  return Boolean(filters.stage || filters.tag || filters.minRating || filters.q.trim())
}
