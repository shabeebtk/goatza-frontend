/**
 * The plans contract with the backend (apps/billing). Shapes only: what each
 * plan includes is data the founder edits, so nothing here names a number.
 */

/** Who a plan is for. An organization is a club, a team or an academy. */
export type PlanAudience = "person" | "organization"
export type PlanTier = "free" | "pro"
export type PlanInterval = "month" | "year"
export type FeatureKind = "switch" | "limit"

export type PlanPrice = {
  currency: string
  interval: PlanInterval
  /** In the currency's smallest unit: paise for INR, so ₹99 is 9900. */
  amount: number
}

/** The cheapest plan that would give this account more of one feature. */
export type PlanUpgrade = {
  plan_key: string
  plan_name: string
  /** `true` for a switch; a number or null (no limit) for a limit. */
  value: number | null | true
  /** "50", "No limit", "Included". */
  value_label: string
  price_from: PlanPrice | null
}

// ── A refusal ─────────────────────────────────────────────────

export type PlanErrorCode = "plan_limit" | "plan_required"

/** A plan refusal's `data`, plus the sentence that came beside it. */
export type PlanErrorPayload = {
  code: PlanErrorCode
  message: string
  feature: string
  feature_name: string
  audience: PlanAudience
  limit: number | null
  used: number | null
  plan: { key: string; name: string }
  upgrade: PlanUpgrade | null
  pricing_visible: boolean
  subscriptions_open: boolean
}

// ── GET /billing/entitlements ─────────────────────────────────

export type EntitlementFeature = {
  key: string
  name: string
  kind: FeatureKind
  /** Plural, limits only: "trials". */
  unit: string
  available: boolean
  enforced: boolean
  enabled: boolean
  /** Limits only. null is no limit. */
  limit: number | null
  used: number | null
  /** The sentence for a sheet the client opens itself. */
  message: string
  upgrade: PlanUpgrade | null
}

export type Entitlements = {
  account: { type: PlanAudience; id: string }
  plans_live: boolean
  pricing_visible: boolean
  subscriptions_open: boolean
  plan: { key: string; name: string; tier: PlanTier; is_default: boolean }
  is_pro: boolean
  features: EntitlementFeature[]
}

// ── GET /public/billing/plans ─────────────────────────────────

export type PublicPlanFeature = {
  key: string
  name: string
  kind: FeatureKind
  unit: string
  /** false: not built yet, shown as "Soon". */
  available: boolean
  enabled: boolean
  limit: number | null
  /** Replaces the tick, the dash or the number when it isn't empty. */
  display: string
}

export type PublicPlan = {
  key: string
  name: string
  tagline: string
  tier: PlanTier
  is_default: boolean
  prices: PlanPrice[]
  features: PublicPlanFeature[]
}

export type PublicPlans = {
  pricing_visible: boolean
  subscriptions_open: boolean
  /** Both empty while pricing_visible is false. */
  plans: Record<PlanAudience, PublicPlan[]>
}

// ── Payments (Phase 2): /billing/* ────────────────────────────

/**
 * Whose billing a screen is about. A person's is always the signed-in person's;
 * a club's names its org, and every request for it is made as that org.
 */
export type BillingAccount = { kind: "person" } | { kind: "organization"; orgId: string }

/** Razorpay's words, stored as they came (backend `SubscriptionStatus`). */
export type SubscriptionStatus =
  | "created"
  | "authenticated"
  | "active"
  | "pending"
  | "halted"
  | "cancelled"
  | "completed"
  | "expired"
  | "paused"

export type BillingMoney = { amount: number; currency: string }

export type BillingSubscription = {
  id: string
  plan_key: string
  plan_name: string
  interval: PlanInterval
  amount: number
  currency: string
  status: SubscriptionStatus
  /** A renewal failed and is being retried: Pro stays on meanwhile. */
  in_grace: boolean
  current_period_end: string | null
  next_charge_at: string | null
  /** Set to end when the paid period does (also true once cancelled in its period). */
  cancel_at_period_end: boolean
  /** The latest payment's, already masked: "UPI · ra•••@okhdfcbank". */
  method_detail: string
}

/** A switch or a resume, authorised, that starts when the current period ends. */
export type ScheduledSubscription = {
  id: string
  interval: PlanInterval
  amount: number
  starts_at: string | null
  status: SubscriptionStatus
}

/**
 * Which subscription a billing call is about (backend `Plan.kind`): the
 * membership (Free / Pro), or monthly credits (autopay for boost credits).
 */
export type SubscriptionKind = "membership" | "credits"

/** GET /billing/subscription, and what confirm and cancel answer. */
export type BillingSummary = {
  /** Which subscription the blocks below are about. Absent on an older server. */
  kind?: SubscriptionKind
  plan: { key: string; name: string; tier: PlanTier }
  subscription: BillingSubscription | null
  scheduled: ScheduledSubscription | null
  /** A person: always. A club member: only with billing.manage. */
  can_manage: boolean
  subscriptions_open: boolean
  /** The current plan's prices, to offer the switch. Null when it has none. */
  prices: Record<PlanInterval, BillingMoney | null>
}

/** What the browser hands to Razorpay's own checkout. Public values only. */
export type RazorpayCheckoutOptions = {
  key: string
  subscription_id: string
  name: string
  description: string
  prefill: { name?: string; email?: string; contact?: string }
  notes: Record<string, string>
  theme: { color: string }
}

/**
 * What the browser hands to Razorpay's checkout for ONE payment (an order: a
 * credit pack). Public values only. `notes.goatza_purchase_id` is ours.
 */
export type RazorpayOrderOptions = {
  key: string
  order_id: string
  amount: number
  currency: string
  name: string
  description: string
  prefill: { name?: string; email?: string; contact?: string }
  notes: Record<string, string>
  theme: { color: string }
}

/** POST checkout, subscription/switch and subscription/resume (201). */
export type CheckoutStart = {
  /** OURS. Confirm sends this one back, never the one checkout returns. */
  subscription_id: string
  checkout: RazorpayCheckoutOptions
}

export type PaymentStatus = "captured" | "failed" | "refunded"

export type PaymentRow = {
  id: string
  /** Null for a failed payment: it has no receipt. */
  receipt_number: string | null
  status: PaymentStatus
  paid_at: string | null
  created_at?: string
  amount: number
  currency: string
  description: string
  method_detail: string
}

export type PaymentsPage = { results: PaymentRow[]; next_cursor: string | null }

export type Receipt = PaymentRow & {
  period_start: string | null
  period_end: string | null
  provider_payment_id: string
  seller: { name: string; email: string; phone: string }
  buyer: { name: string; email: string }
}

/** `data.code` of a billing refusal. A contract with apps/billing/errors.py. */
export type BillingErrorCode =
  | "subscriptions_closed"
  | "payments_unavailable"
  | "invalid_plan"
  | "wrong_audience"
  | "invalid_interval"
  | "already_subscribed"
  | "use_switch"
  | "use_resume"
  | "nothing_to_cancel"
  | "nothing_to_switch"
  | "nothing_to_resume"
  | "invalid_signature"
  | "forbidden"
  | "not_found"
  | "invalid_cursor"
  | "throttled"
  // Credits (Phase 4A): packs and monthly credits.
  | "credits_closed"
  | "invalid_pack"
  | "invalid"
