/**
 * Billing's pure pieces: whose account a screen is about, its routes, its dates,
 * and the sentence for a refusal. No React and no requests, so all of it is
 * tested on its own.
 */

import { isAxiosError } from "axios"

import type { RequestActor } from "@/core/api/axios"

import type { BillingAccount, BillingErrorCode, PlanAudience } from "./types"

// ── The account ───────────────────────────────────────────────

export const PERSON_ACCOUNT: BillingAccount = { kind: "person" }

export function orgAccount(orgId: string): BillingAccount {
  return { kind: "organization", orgId }
}

/** Who a billing request is made as. */
export function accountActor(account: BillingAccount): RequestActor {
  return account.kind === "organization"
    ? { type: "organization", id: account.orgId }
    : { type: "user" }
}

export function accountAudience(account: BillingAccount): PlanAudience {
  return account.kind === "organization" ? "organization" : "person"
}

/** A stable string for query keys. */
export function accountKey(account: BillingAccount): string {
  return account.kind === "organization" ? `org:${account.orgId}` : "person"
}

// ── Routes ────────────────────────────────────────────────────

/** The Billing page: /settings/billing, or the club's under its dashboard. */
export function billingHref(account: BillingAccount): string {
  return account.kind === "organization"
    ? `/organization/admin/${account.orgId}/billing`
    : "/settings/billing"
}

/** The credits wallet: /settings/billing/credits, or the club's. */
export function creditsHref(account: BillingAccount): string {
  return `${billingHref(account)}/credits`
}

export function receiptHref(account: BillingAccount, paymentId: string): string {
  return `${billingHref(account)}/receipts/${paymentId}`
}

/** The result screen after checkout; a failure carries its reason. */
export function welcomeHref(
  account: BillingAccount,
  failure?: { reason?: string | null }
): string {
  const base = `${billingHref(account)}/welcome`
  if (!failure) return base
  const params = new URLSearchParams({ status: "failed" })
  const reason = (failure.reason ?? "").trim()
  if (reason) params.set("reason", reason.slice(0, 200))
  return `${base}?${params.toString()}`
}

// ── Dates ─────────────────────────────────────────────────────

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
})

/** "25 Nov 2027", in India's time (where the charges are made and read). "" for nothing. */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return ""
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : DAY.format(date)
}

// ── Refusals ──────────────────────────────────────────────────

export const PAYMENTS_PAUSED_MESSAGE = "Payments are paused for a moment. Please try again later."
export const CREDITS_CLOSED_MESSAGE = "Credits aren't available yet."
export const BILLING_NETWORK_MESSAGE =
  "Couldn't reach Goatza. Check your connection and try again."
const FALLBACK_MESSAGE = "Something went wrong. Please try again."

/** `data.code` of a billing refusal, or null. */
export function billingErrorCode(error: unknown): BillingErrorCode | null {
  if (!isAxiosError(error)) return null
  const code = (error.response?.data as { data?: { code?: unknown } } | undefined)?.data?.code
  return typeof code === "string" ? (code as BillingErrorCode) : null
}

/**
 * What to say about a failed billing request. The server's own sentence, except
 * three of ours: payments being paused (no keys, or the provider failing),
 * credits not open yet, and no answer at all.
 */
export function billingErrorSentence(error: unknown): string {
  if (isAxiosError(error)) {
    if (!error.response) return BILLING_NETWORK_MESSAGE
    if (billingErrorCode(error) === "payments_unavailable") return PAYMENTS_PAUSED_MESSAGE
    if (billingErrorCode(error) === "credits_closed") return CREDITS_CLOSED_MESSAGE
    const message = (error.response.data as { message?: unknown } | undefined)?.message
    if (typeof message === "string" && message.trim()) return message
    return FALLBACK_MESSAGE
  }
  if (error instanceof Error && error.message) return error.message
  return FALLBACK_MESSAGE
}
