/**
 * Fixtures for the credits tests: the shapes /billing/credits answers
 * (apps/credits/tests pins the other side). Not imported by the app.
 */

import type { BillingSubscription } from "../types"
import type { CreditLot, CreditPack, CreditTransaction, Wallet } from "./types"

export const PACKS: CreditPack[] = [
  { key: "credits_100", name: "100 credits", credits: 100, bonus_credits: 0, total: 100, amount: 9900, currency: "INR", highlight: "" },
  { key: "credits_550", name: "550 credits", credits: 500, bonus_credits: 50, total: 550, amount: 49900, currency: "INR", highlight: "Popular" },
  { key: "credits_1200", name: "1,200 credits", credits: 1000, bonus_credits: 200, total: 1200, amount: 99900, currency: "INR", highlight: "Best value" },
]

export function lot(overrides: Partial<CreditLot> = {}): CreditLot {
  return {
    id: "lot-1",
    source: "pack",
    credits_total: 550,
    credits_remaining: 550,
    expires_at: "2027-11-28T06:00:00Z",
    created_at: "2026-11-28T06:00:00Z",
    ...overrides,
  }
}

export function creditsSubscription(
  overrides: Partial<BillingSubscription> = {}
): BillingSubscription {
  return {
    id: "sub-c1",
    plan_key: "credits_person_300",
    plan_name: "Credits 300 / month",
    interval: "month",
    amount: 24900,
    currency: "INR",
    status: "active",
    in_grace: false,
    current_period_end: "2026-12-28T06:00:00Z",
    next_charge_at: "2026-12-28T06:00:00Z",
    cancel_at_period_end: false,
    method_detail: "UPI · ra•••@okhdfcbank",
    ...overrides,
  }
}

export function wallet(overrides: Partial<Wallet> = {}): Wallet {
  return {
    credits_open: true,
    boosts_open: false,
    can_manage: true,
    balance: 0,
    expiring_soon: null,
    lots: [],
    packs: PACKS,
    plans: [
      { key: "credits_person_300", name: "Credits 300 / month", monthly_credits: 300, amount: 24900, currency: "INR" },
    ],
    subscription: null,
    scheduled: null,
    monthly: null,
    ...overrides,
  }
}

export function transaction(n: number, overrides: Partial<CreditTransaction> = {}): CreditTransaction {
  return {
    id: `txn-${n}`,
    kind: "credit",
    amount: 100,
    balance_after: 100,
    reason: "Pack · 100 credits",
    created_at: "2026-11-28T06:00:00Z",
    ...overrides,
  }
}
