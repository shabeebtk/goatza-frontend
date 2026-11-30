import api from "@/core/api/axios"

import { accountActor } from "../billing"
import type {
  BillingAccount,
  BillingSummary,
  CheckoutStart,
  PaymentsPage,
  PlanInterval,
  Receipt,
  SubscriptionKind,
} from "../types"

/**
 * /billing/* (apps/billing, "Payments" in the backend CLAUDE.md). Every call
 * names the account it is for, so a screen about the club never asks as the
 * person, whichever account the switcher is on.
 */

const as = (account: BillingAccount) => ({ actor: accountActor(account) })

export const startCheckoutApi = async (
  account: BillingAccount,
  planKey: string,
  interval: PlanInterval
): Promise<CheckoutStart> => {
  const res = await api.post("/billing/checkout", { plan_key: planKey, interval }, as(account))
  return res.data.data
}

export const confirmCheckoutApi = async (
  account: BillingAccount,
  body: { subscription_id: string; payment_id: string; signature: string }
): Promise<BillingSummary> => {
  const res = await api.post("/billing/checkout/confirm", body, as(account))
  return res.data.data
}

export const getBillingSummaryApi = async (account: BillingAccount): Promise<BillingSummary> => {
  const res = await api.get("/billing/subscription", as(account))
  return res.data.data
}

/** Cancel at period end: the membership, or with `kind: "credits"` the monthly credits. */
export const cancelSubscriptionApi = async (
  account: BillingAccount,
  kind?: SubscriptionKind
): Promise<BillingSummary> => {
  const res = await api.post("/billing/subscription/cancel", kind ? { kind } : {}, as(account))
  return res.data.data
}

export const switchSubscriptionApi = async (
  account: BillingAccount,
  interval: PlanInterval
): Promise<CheckoutStart> => {
  const res = await api.post("/billing/subscription/switch", { interval }, as(account))
  return res.data.data
}

export const resumeSubscriptionApi = async (
  account: BillingAccount,
  kind?: SubscriptionKind
): Promise<CheckoutStart> => {
  const res = await api.post("/billing/subscription/resume", kind ? { kind } : {}, as(account))
  return res.data.data
}

export const getPaymentsApi = async (
  account: BillingAccount,
  cursor?: string | null
): Promise<PaymentsPage> => {
  const res = await api.get("/billing/payments", {
    ...as(account),
    params: cursor ? { cursor } : undefined,
  })
  return res.data.data
}

export const getReceiptApi = async (account: BillingAccount, paymentId: string): Promise<Receipt> => {
  const res = await api.get(`/billing/payments/${encodeURIComponent(paymentId)}`, as(account))
  return res.data.data
}
