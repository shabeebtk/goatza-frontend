import type { Entitlements, PlanErrorPayload, PlanUpgrade, PublicPlan, PublicPlans } from "./types"

/**
 * Fixtures for the plans tests, in the shapes the backend really answers with
 * (apps/billing/tests pins the other side). Not imported by the app.
 */

export const CLUB_PRO_UPGRADE: PlanUpgrade = {
  plan_key: "club_pro",
  plan_name: "Club Pro",
  value: 50,
  value_label: "50",
  price_from: { amount: 99900, currency: "INR", interval: "month" },
}

export function planError(overrides: Partial<PlanErrorPayload> = {}): PlanErrorPayload {
  return {
    code: "plan_limit",
    message: "Your plan includes 2 squads.",
    feature: "org.squads",
    feature_name: "Squads",
    audience: "organization",
    limit: 2,
    used: 2,
    plan: { key: "club_free", name: "Free" },
    upgrade: CLUB_PRO_UPGRADE,
    pricing_visible: true,
    subscriptions_open: false,
    ...overrides,
  }
}

/** The response body a refusal arrives in. */
export function planErrorBody(overrides: Partial<PlanErrorPayload> = {}) {
  const { message, ...data } = planError(overrides)
  return {
    success: false,
    message,
    data: { ...data, errors: { non_field_errors: message } },
  }
}

export function entitlements(overrides: Partial<Entitlements> = {}): Entitlements {
  return {
    account: { type: "organization", id: "org-1" },
    plans_live: true,
    pricing_visible: true,
    subscriptions_open: false,
    plan: { key: "club_free", name: "Free", tier: "free", is_default: true },
    is_pro: false,
    features: [
      {
        key: "org.active_trials",
        name: "Active trials",
        kind: "limit",
        unit: "trials",
        available: true,
        enforced: true,
        enabled: true,
        limit: 2,
        used: 2,
        message: "Your plan includes 2 trials at a time. Close one to open another.",
        upgrade: { ...CLUB_PRO_UPGRADE, value: null, value_label: "No limit" },
      },
      {
        key: "org.squads",
        name: "Squads",
        kind: "limit",
        unit: "squads",
        available: true,
        enforced: true,
        enabled: true,
        limit: 2,
        used: 2,
        message: "Your plan includes 2 squads.",
        upgrade: CLUB_PRO_UPGRADE,
      },
      {
        key: "org.branches",
        name: "Branches",
        kind: "limit",
        unit: "branches",
        available: true,
        enforced: true,
        enabled: true,
        limit: 1,
        used: 1,
        message: "Your plan includes 1 branch.",
        upgrade: { ...CLUB_PRO_UPGRADE, value: 10, value_label: "10" },
      },
    ],
    ...overrides,
  }
}

const freePlayer: PublicPlan = {
  key: "player_free",
  name: "Free",
  tagline: "",
  tier: "free",
  is_default: true,
  prices: [],
  features: [
    { key: "person.highlights", name: "Highlight videos", kind: "limit", unit: "highlights", available: true, enabled: true, limit: 10, display: "" },
    { key: "person.cv_designs", name: "CV designs + PDF", kind: "switch", unit: "", available: false, enabled: false, limit: null, display: "" },
    { key: "person.profile_viewers", name: "Who viewed your profile", kind: "switch", unit: "", available: false, enabled: false, limit: null, display: "Count only" },
    { key: "person.monthly_credits", name: "Boost credits every month", kind: "limit", unit: "credits", available: false, enabled: false, limit: 0, display: "" },
    { key: "person.pro_badge", name: "Pro badge", kind: "switch", unit: "", available: true, enabled: false, limit: null, display: "" },
  ],
}

const playerPro: PublicPlan = {
  key: "player_pro",
  name: "Player Pro",
  tagline: "",
  tier: "pro",
  is_default: false,
  prices: [
    { currency: "INR", interval: "month", amount: 9900 },
    { currency: "INR", interval: "year", amount: 79900 },
  ],
  features: [
    { ...freePlayer.features[0], limit: 30 },
    { ...freePlayer.features[1], enabled: true },
    { ...freePlayer.features[2], enabled: true, display: "Full list" },
    { ...freePlayer.features[3], enabled: true, limit: 50 },
    { ...freePlayer.features[4], enabled: true },
  ],
}

const clubFree: PublicPlan = {
  key: "club_free",
  name: "Free",
  tagline: "",
  tier: "free",
  is_default: true,
  prices: [],
  features: [
    { key: "org.active_trials", name: "Active trials", kind: "limit", unit: "trials", available: true, enabled: true, limit: 2, display: "" },
    { key: "org.applicant_export", name: "Applicant download", kind: "switch", unit: "", available: true, enabled: false, limit: null, display: "" },
  ],
}

const clubPro: PublicPlan = {
  key: "club_pro",
  name: "Club Pro",
  tagline: "",
  tier: "pro",
  is_default: false,
  prices: [
    { currency: "INR", interval: "month", amount: 99900 },
    { currency: "INR", interval: "year", amount: 799900 },
  ],
  features: [
    { ...clubFree.features[0], limit: null },
    { ...clubFree.features[1], enabled: true },
  ],
}

export function publicPlans(overrides: Partial<PublicPlans> = {}): PublicPlans {
  return {
    pricing_visible: true,
    subscriptions_open: false,
    plans: { person: [freePlayer, playerPro], organization: [clubFree, clubPro] },
    ...overrides,
  }
}
