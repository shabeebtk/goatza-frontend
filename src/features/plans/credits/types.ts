/**
 * Credits (backend apps/credits, "Credits" in the backend CLAUDE.md): Goatza's
 * own currency for boosts. The contract of /billing/credits*.
 *
 * Amounts of money are in paise; credits are whole numbers.
 */

import type {
  BillingSubscription,
  RazorpayOrderOptions,
  ScheduledSubscription,
} from "../types"

/** Where a lot of credits came from. */
export type CreditSource = "pack" | "autopay" | "pro_monthly" | "grant"

/** One arrival of credits, with its own expiry. */
export type CreditLot = {
  id: string
  source: CreditSource
  credits_total: number
  credits_remaining: number
  expires_at: string
  created_at: string
}

/** A pack for sale. `total` = credits + bonus_credits. */
export type CreditPack = {
  key: string
  name: string
  credits: number
  bonus_credits: number
  total: number
  amount: number
  currency: string
  /** A chip on the card ("Popular"), or "". */
  highlight: string
}

/** A monthly credits plan (autopay), bought through /billing/checkout. */
export type CreditPlanOffer = {
  key: string
  name: string
  monthly_credits: number
  amount: number
  currency: string
}

/** GET /billing/credits. */
export type Wallet = {
  credits_open: boolean
  boosts_open: boolean
  /** A person: always. A club member: only with billing.manage. */
  can_manage: boolean
  balance: number
  /** The soonest lot, when it expires within 30 days. */
  expiring_soon: { credits: number; expires_at: string } | null
  /** Unexpired lots with something left, soonest expiry first. */
  lots: CreditLot[]
  /** Empty while credits are closed. */
  packs: CreditPack[]
  /** Empty while credits are closed. */
  plans: CreditPlanOffer[]
  /** The monthly credits subscription. */
  subscription: BillingSubscription | null
  scheduled: ScheduledSubscription | null
  /** Pro's monthly credits, when this account gets them. */
  monthly: { credits: number; next_grant_at: string | null } | null
}

/** POST /billing/credits/checkout/confirm: the wallet, plus the purchase's lot. */
export type PackConfirmAnswer = Wallet & {
  purchase?: { id: string; status: string }
  /** Null while the payment is still being confirmed. */
  lot: CreditLot | null
}

export type CreditTransactionKind = "credit" | "debit" | "expire" | "refund" | "reversal"

/** One ledger row. `amount` is signed: + added, − taken away. */
export type CreditTransaction = {
  id: string
  kind: CreditTransactionKind
  amount: number
  balance_after: number
  reason: string
  created_at: string
}

export type CreditHistoryPage = {
  results: CreditTransaction[]
  next_cursor: string | null
}

/** POST /billing/credits/checkout (201). */
export type PackCheckoutStart = {
  /** OURS. Confirm sends this one back, never the order id checkout returns. */
  purchase_id: string
  checkout: RazorpayOrderOptions
}
