/**
 * Scouting: a coach's or scout's private watchlists (backend apps/scouting,
 * envelope `{success, message, data}`; refusals carry `data.code`).
 *
 * Every endpoint is the PERSON's own: an org actor gets 403
 * `switch_to_personal` and a player 403 `not_a_scout`, so the client only asks
 * while a coach or scout is acting as themselves.
 */

export const SCOUT_TOOLS_FEATURE = "person.scout_tools"
export const WATCHLIST_PLAYERS_FEATURE = "person.watchlist_players"

export type ScoutStage = "watching" | "contacted" | "trial" | "signed" | "passed"

export type ScoutSort = "added" | "rating" | "name"

/** Used until the overview has answered with the server's own labels. */
export const STAGE_LABELS: Record<ScoutStage, string> = {
  watching: "Watching",
  contacted: "Contacted",
  trial: "Trial",
  signed: "Signed",
  passed: "Passed",
}

export const SORT_OPTIONS: { value: ScoutSort; label: string }[] = [
  { value: "added", label: "Newest" },
  { value: "rating", label: "Rating" },
  { value: "name", label: "Name" },
]

/** The server's own rules, mirrored for instant feedback. */
export const TAGS_MAX = 5
export const TAG_MAX_LEN = 24
export const NOTE_MAX = 2000
export const LIST_NAME_MAX = 40
export const COMPARE_MAX = 3

export type WatchlistSummary = {
  id: string
  name: string
  is_default: boolean
  order: number
  /** Visible entries on this list. */
  count: number
}

/** GET /scouting/overview */
export type ScoutingOverview = {
  lists: WatchlistSummary[]
  total_players: number
  /** The plan's number, or null when there is none. */
  limit: number | null
  /** person.scout_tools */
  pro: boolean
  stages: { key: ScoutStage; label: string }[]
  tags: string[]
}

export type ScoutPlayer = {
  id: string
  username: string
  name: string
  profile_photo: string
  headline: string
  role: string
  city: string
  primary_sport: string | null
  primary_position: string | null
  /** "U17" / "Senior" — never a birthdate or an age. */
  age_group: string | null
  is_pro: boolean
}

export type WatchlistEntry = {
  id: string
  list_id: string
  added_at: string
  updated_at: string
  rating: number | null
  stage: ScoutStage
  tags: string[]
  note: string
  player: ScoutPlayer
}

export type EntriesPage = {
  results: WatchlistEntry[]
  next_cursor: string | null
}

/** What a list is filtered by — kept in the URL. */
export type EntryFilters = {
  stage: ScoutStage | ""
  tag: string
  minRating: number | null
  q: string
  sort: ScoutSort
}

export const DEFAULT_FILTERS: EntryFilters = {
  stage: "",
  tag: "",
  minRating: null,
  q: "",
  sort: "added",
}

export type EntryPatch = Partial<Pick<WatchlistEntry, "rating" | "stage" | "tags" | "note">>

/** GET /scouting/players/<username> — the Watch button. */
export type PlayerOnList = { list_id: string; list_name: string; entry_id: string }

export type CompareAttribute = { name: string; data_type: string; value: string }

/** The diary summary, as the showcase serializer shapes it. */
export type CompareMatchSummary = {
  total_matches: number
  wins: number
  losses: number
  draws: number
  minutes_total: number
  average_rating: number | null
  form: (number | null)[]
  stats: {
    stat_field_id: string
    name: string
    short_label: string
    unit: string
    value_type: string
    total: number | string
    entries_count: number
    zero_count: number
  }[]
}

export type CompareItem = {
  entry: WatchlistEntry
  height_cm: number | null
  weight_kg: number | null
  attributes: CompareAttribute[] | null
  highlights_count: number
  verified_career_count: number
  match_summary: CompareMatchSummary | null
}

/** GET /scouting/lists/<id>/report */
export type ScoutReport = {
  list: { id: string; name: string }
  generated_at: string
  owner_name: string
  entries: WatchlistEntry[]
}
