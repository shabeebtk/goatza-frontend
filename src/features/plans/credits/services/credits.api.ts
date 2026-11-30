import api from "@/core/api/axios"

import { accountActor } from "../../billing"
import type { BillingAccount } from "../../types"
import type {
  CreditHistoryPage,
  PackCheckoutStart,
  PackConfirmAnswer,
  Wallet,
} from "../types"

/**
 * /billing/credits* (apps/credits, "Credits" in the backend CLAUDE.md). Every
 * call names the account it is for, like Billing: the club's wallet is asked as
 * the club whatever the switcher is on. Monthly credits (autopay) use Billing's
 * own checkout, confirm, cancel and resume (`services/billing.api.ts`).
 */

const as = (account: BillingAccount) => ({ actor: accountActor(account) })

export const getWalletApi = async (account: BillingAccount): Promise<Wallet> => {
  const res = await api.get("/billing/credits", as(account))
  return res.data.data
}

export const getCreditHistoryApi = async (
  account: BillingAccount,
  cursor?: string | null
): Promise<CreditHistoryPage> => {
  const res = await api.get("/billing/credits/history", {
    ...as(account),
    params: cursor ? { cursor } : undefined,
  })
  return res.data.data
}

export const startPackCheckoutApi = async (
  account: BillingAccount,
  packKey: string
): Promise<PackCheckoutStart> => {
  const res = await api.post("/billing/credits/checkout", { pack_key: packKey }, as(account))
  return res.data.data
}

/** Confirm sends OUR purchase id; the order id checkout returns is never sent. */
export const confirmPackCheckoutApi = async (
  account: BillingAccount,
  body: { purchase_id: string; payment_id: string; signature: string }
): Promise<PackConfirmAnswer> => {
  const res = await api.post("/billing/credits/checkout/confirm", body, as(account))
  return res.data.data
}
