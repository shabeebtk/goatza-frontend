/**
 * Who viewed your profile: the shapes /profile-views/ answers with (backend
 * apps/profileviews, envelope `{success, message, data}`).
 *
 * Everything but `record` is the PERSON's own: an org actor gets 403
 * `switch_to_personal`, so the client never asks while acting as an org.
 */

/** An org's type, or a person's role. */
export type ProfileViewKind =
  | "club"
  | "team"
  | "academy"
  | "player"
  | "coach"
  | "scout"
  | "other"

export type ProfileViewWindow = 7 | 30 | 90

export const PROFILE_VIEW_WINDOWS: ProfileViewWindow[] = [7, 30, 90]
export const DEFAULT_PROFILE_VIEW_WINDOW: ProfileViewWindow = 90

/** GET /profile-views/summary: the entry on your own profile. */
export type ProfileViewSummary = {
  last_7_days: number
  last_90_days: number
  clubs_90_days: number
  locked: boolean
}

export type ProfileViewsByKind = {
  clubs: number
  coaches: number
  scouts: number
  players: number
  others: number
}

/**
 * One viewer. When `is_private` is true the name, username, avatar and
 * target_type are null and `label` is "A coach from Kerala": nothing in it
 * points at who it was.
 */
export type ProfileViewItem = {
  id: string
  kind: ProfileViewKind
  is_private: boolean
  name: string | null
  username: string | null
  avatar: string | null
  subtitle: string | null
  target_type: "user" | "organization" | null
  label: string
  place: string | null
  views: number
  last_viewed_at: string
}

/** A later page: the rows only. */
export type ProfileViewsPage = {
  results: ProfileViewItem[]
  next_cursor: string | null
}

/** The first page (no cursor): the window's numbers and the first rows. */
export type ProfileViewsFirstPage = ProfileViewsPage & {
  days: ProfileViewWindow
  total: number
  unique_viewers: number
  by_kind: ProfileViewsByKind
  top_places: { place: string; count: number }[]
  trend: { date: string; count: number }[]
  locked: boolean
}

export type ProfileViewSettings = {
  private_browsing: boolean
}

/** The Pro feature behind the list. */
export const PROFILE_VIEWERS_FEATURE = "person.profile_viewers"
