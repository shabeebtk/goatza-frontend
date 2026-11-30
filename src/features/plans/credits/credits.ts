/**
 * Credits' pure pieces: the words, the numbers, the signs. No React and no
 * requests, so all of it is tested on its own.
 *
 * Nothing here names a price or an amount the server didn't send; the two
 * durations are the server's rules (CREDITS_PURCHASED_EXPIRY_MONTHS, and Pro's
 * monthly credits lasting until the next month's).
 */

import { formatDay } from "../billing"
import { formatRupees } from "../format"
import type {
  CreditPack,
  CreditPlanOffer,
  CreditSource,
  CreditTransactionKind,
  PackConfirmAnswer,
  Wallet,
} from "./types"

const COUNT = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 })

/** 1200 → "1,200" (the Indian grouping, like the prices). */
export function formatCredits(count: number): string {
  return COUNT.format(count)
}

/** +550 / −100, with a real minus sign. Never colour alone: the sign says it. */
export function signedCredits(amount: number): string {
  if (amount > 0) return `+${formatCredits(amount)}`
  if (amount < 0) return `−${formatCredits(-amount)}`
  return "0"
}

export const SOURCE_LABEL: Record<CreditSource, string> = {
  pack: "From a pack",
  autopay: "Monthly credits",
  pro_monthly: "Pro monthly",
  grant: "From Goatza",
}

export const KIND_LABEL: Record<CreditTransactionKind, string> = {
  credit: "Added",
  debit: "Spent",
  expire: "Expired",
  refund: "Refunded",
  reversal: "Removed",
}

/** "500 + 50 bonus", or "" for a pack with no bonus. */
export function packSplit(pack: Pick<CreditPack, "credits" | "bonus_credits">): string {
  if (!pack.bonus_credits) return ""
  return `${formatCredits(pack.credits)} + ${formatCredits(pack.bonus_credits)} bonus`
}

/** "300 credits every month · ₹249/month". */
export function planLine(plan: CreditPlanOffer): string {
  return `${formatCredits(plan.monthly_credits)} credits every month · ${formatRupees(plan.amount)}/month`
}

/** "40 expire on 12 Dec 2026", or "" when nothing expires soon. */
export function expiringLine(wallet: Pick<Wallet, "expiring_soon">): string {
  const soon = wallet.expiring_soon
  if (!soon) return ""
  return `${formatCredits(soon.credits)} expire on ${formatDay(soon.expires_at)}`
}

/** "Pro adds 50 credits every month. Next: 12 Jan 2027. They last one month." */
export function monthlyLine(monthly: NonNullable<Wallet["monthly"]>): string {
  const next = formatDay(monthly.next_grant_at)
  return `Pro adds ${formatCredits(monthly.credits)} credits every month.${
    next ? ` Next: ${next}.` : ""
  } They last one month.`
}

export function stopMonthlyMessage(until: string): string {
  return until
    ? `You keep the credits you have; no more will arrive after ${until}.`
    : "You keep the credits you have; no more will arrive."
}

export const BOOSTS_LINE = "Credits pay for boosts: promote your trials, posts, page or profile."
export const BOOSTS_SOON_LINE = "Boosts are coming soon."
export const PACKS_LAST_LINE = "Credits you buy last 12 months."
export const OWNER_ONLY_CREDITS_LINE = "Only an owner can buy credits."
export const PAYMENT_RECEIVED_PENDING =
  "Payment received. Your credits will appear in a moment."
export const CREDITS_GRACE_LINE =
  "Your renewal didn't go through. We'll try again over the next few days. You keep the credits you have."

/** The wallet part of a confirm's answer (without its purchase and lot). */
export function walletOf(answer: PackConfirmAnswer): Wallet {
  return {
    credits_open: answer.credits_open,
    boosts_open: answer.boosts_open,
    can_manage: answer.can_manage,
    balance: answer.balance,
    expiring_soon: answer.expiring_soon,
    lots: answer.lots,
    packs: answer.packs,
    plans: answer.plans,
    subscription: answer.subscription,
    scheduled: answer.scheduled,
    monthly: answer.monthly,
  }
}

/** "{total} credits added". */
export function creditsAddedTitle(total: number): string {
  return `${formatCredits(total)} credits added`
}
