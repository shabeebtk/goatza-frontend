/**
 * Boost fixtures, for tests only: the shapes the server sends (backend
 * apps/boosts), with overrides.
 */

import type {
  Boost,
  BoostEstimate,
  BoostForTarget,
  BoostPrices,
  PromotedFeedItem,
  PromotedItem,
} from "./types"

export function prices(overrides: Partial<BoostPrices> = {}): BoostPrices {
  return {
    boosts_open: true,
    credits_open: true,
    balance: 1000,
    prices: {
      trial: { "3": 150, "7": 300, "14": 500 },
      post: { "3": 50, "7": 100, "14": 175 },
      page: { "3": 100, "7": 200, "14": 350 },
      profile: { "3": 75, "7": 150, "14": 250 },
    },
    radius_choices: [25, 50, 100, 250],
    ...overrides,
  }
}

export function estimate(overrides: Partial<BoostEstimate> = {}): BoostEstimate {
  return {
    eligible: true,
    reason: "",
    people: 340,
    price: { "3": 50, "7": 100, "14": 175 },
    balance: 1000,
    center_label: "Kochi",
    sport_name: "Football",
    ...overrides,
  }
}

const DAY = 24 * 60 * 60 * 1000

export function boost(overrides: Partial<Boost> = {}): Boost {
  const starts = new Date("2026-11-30T06:00:00Z")
  return {
    id: "boost-1",
    target_type: "post",
    target_id: "post-1",
    title: "Match day highlights",
    status: "active",
    stop_reason: "",
    days: 7,
    credits: 100,
    refunded_credits: 0,
    starts_at: starts.toISOString(),
    ends_at: new Date(starts.getTime() + 7 * DAY).toISOString(),
    ended_at: null,
    days_left: 6,
    audience: {
      radius_km: 50,
      same_sport: true,
      who: "everyone",
      center_label: "Kochi",
      sport_name: "Football",
    },
    audience_estimate: 340,
    target: { name: "Match day highlights", subtitle: "Asha Player", image: "" },
    stats: {
      impressions: 120,
      reach: 80,
      taps: 9,
      pushes_sent: 0,
      applications_from_taps: null,
      daily: [
        { date: "2026-11-30", impressions: 70, taps: 4 },
        { date: "2026-12-01", impressions: 50, taps: 5 },
      ],
    },
    ...overrides,
  }
}

export function forTarget(overrides: Partial<BoostForTarget> = {}): BoostForTarget {
  return { boost: null, can_boost: true, reason: "", ...overrides }
}

export function promotedProfile(id = "user-9"): PromotedItem {
  return {
    boost_id: `boost-${id}`,
    type: "profile",
    promoted: true,
    item: {
      id,
      name: "Bilal Player",
      username: "bilal",
      role: "player",
      headline: "Striker",
      profile_photo: "",
      city: "Kochi",
      followers_count: 3,
      distance_km: 4.5,
      is_following: false,
      highlights_count: 0,
    },
  }
}

export function promotedPage(id = "org-9"): PromotedItem {
  return {
    boost_id: `boost-${id}`,
    type: "page",
    promoted: true,
    item: {
      id,
      name: "Bright Academy",
      username: "brightacademy",
      type: "academy",
      is_verified: false,
      logo: "",
      headline: "",
      level: "",
      city: "Kochi",
      followers_count: 10,
      distance_km: 2,
      is_following: false,
    },
  }
}

export function promotedFeedPage(position = 3, id = "org-9"): PromotedFeedItem {
  return { ...promotedPage(id), position }
}
