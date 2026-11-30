import type { BillingAccount } from "@/features/plans/types"

/**
 * The boosts contract: the backend's /boosts endpoints ("Boosts" in the backend
 * CLAUDE.md) and the Promoted slots the feed, Recruitments and Explore carry.
 */

export type BoostTargetType = "trial" | "post" | "page" | "profile"

export type BoostStatus = "active" | "ended" | "cancelled" | "stopped"

export type BoostStopReason = "" | "target_unavailable" | "admin"

export type BoostDays = 3 | 7 | 14

/** "everyone" | "players" | "coaches_scouts" | "clubs" | "clubs_coaches_scouts" */
export type BoostWho =
  | "everyone"
  | "players"
  | "coaches_scouts"
  | "clubs"
  | "clubs_coaches_scouts"

/** Credits per length, keyed "3" | "7" | "14". */
export type BoostPriceByDays = Record<"3" | "7" | "14", number>

export type BoostPrices = {
  boosts_open: boolean
  credits_open: boolean
  balance: number
  prices: Record<BoostTargetType, BoostPriceByDays>
  radius_choices: number[]
}

export type BoostEstimate = {
  eligible: boolean
  reason: string
  people: number
  price: BoostPriceByDays
  balance: number
  center_label: string
  sport_name: string | null
}

export type BoostEstimateParams = {
  target_type: BoostTargetType
  target_id: string
  radius_km: number
  same_sport: boolean
  who?: BoostWho
}

export type BoostStartBody = BoostEstimateParams & { days: BoostDays }

export type BoostAudience = {
  radius_km: number | null
  same_sport: boolean
  who: BoostWho | null
  center_label: string
  sport_name: string | null
}

export type BoostTargetPreview = {
  name: string
  subtitle: string
  image: string
}

export type BoostDailyRow = { date: string; impressions: number; taps: number }

export type BoostStats = {
  impressions: number
  reach: number
  taps: number
  pushes_sent: number
  /** A trial's only; null for the other types. */
  applications_from_taps: number | null
  daily: BoostDailyRow[]
}

export type Boost = {
  id: string
  target_type: BoostTargetType
  target_id: string
  title: string
  status: BoostStatus
  stop_reason: BoostStopReason
  days: number
  credits: number
  refunded_credits: number
  starts_at: string
  ends_at: string
  ended_at: string | null
  /** Whole days left (floor), 0 once it is over. */
  days_left: number
  audience: BoostAudience
  audience_estimate: number
  target: BoostTargetPreview
  stats: BoostStats
}

export type BoostsListStatus = "active" | "past"

export type BoostsPage = {
  results: Boost[]
  next_cursor: string | null
}

export type BoostForTarget = {
  boost: Boost | null
  can_boost: boolean
  reason: string
}

// ── The Promoted slots ────────────────────────────────────────

export type BoostSurface = "feed" | "discover" | "explore_players" | "explore_orgs"

export type BoostEventKind = "impression" | "tap"

export type BoostEvent = { boost_id: string; surface: BoostSurface; kind: BoostEventKind }

/** One promoted item beside an organic list: the boost and the card's data. */
export type PromotedItem<T = unknown> = {
  boost_id: string
  type: BoostTargetType
  promoted: true
  item: T
}

/** The feed's promoted item also says where in its page it goes. */
export type PromotedFeedItem = PromotedItem & { position: number }

/** What the Boost sheet is opened with. */
export type BoostSheetRequest = {
  targetType: BoostTargetType
  targetId: string
  /** Whose credits pay (the person, or the club). */
  account: BillingAccount
  preview: BoostTargetPreview
}
