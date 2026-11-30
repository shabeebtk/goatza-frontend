import api from "@/core/api/axios"
import type { RequestActor } from "@/core/api/axios"
import { accountActor } from "@/features/plans/billing"
import type { BillingAccount } from "@/features/plans/types"

import type {
  Boost,
  BoostEstimate,
  BoostEstimateParams,
  BoostEvent,
  BoostForTarget,
  BoostPrices,
  BoostStartBody,
  BoostTargetType,
  BoostsListStatus,
  BoostsPage,
} from "../types"

/**
 * /boosts (apps/boosts, "Boosts" in the backend CLAUDE.md). Every call names the
 * account it is for, like Billing and the wallet: a club's boosts are asked as
 * the club whatever the switcher is on. The bare /boosts is mapped on the
 * server, so the list and a start need no trailing slash.
 */

const as = (account: BillingAccount) => ({ actor: accountActor(account) })

export const getBoostPricesApi = async (account: BillingAccount): Promise<BoostPrices> => {
  const res = await api.get("/boosts/prices", as(account))
  return res.data.data
}

export const getBoostEstimateApi = async (
  account: BillingAccount,
  params: BoostEstimateParams
): Promise<BoostEstimate> => {
  const res = await api.get("/boosts/estimate", {
    ...as(account),
    params: {
      target_type: params.target_type,
      target_id: params.target_id,
      radius_km: params.radius_km,
      same_sport: params.same_sport ? "true" : "false",
      ...(params.who ? { who: params.who } : {}),
    },
  })
  return res.data.data
}

export const startBoostApi = async (
  account: BillingAccount,
  body: BoostStartBody
): Promise<Boost> => {
  const res = await api.post("/boosts", body, as(account))
  return res.data.data
}

export const getBoostsApi = async (
  account: BillingAccount,
  status: BoostsListStatus,
  cursor?: string | null
): Promise<BoostsPage> => {
  const res = await api.get("/boosts", {
    ...as(account),
    params: cursor ? { status, cursor } : { status },
  })
  return res.data.data
}

export const getBoostApi = async (account: BillingAccount, boostId: string): Promise<Boost> => {
  const res = await api.get(`/boosts/${boostId}`, as(account))
  return res.data.data
}

export const cancelBoostApi = async (account: BillingAccount, boostId: string): Promise<Boost> => {
  const res = await api.post(`/boosts/${boostId}/cancel`, {}, as(account))
  return res.data.data
}

export const getBoostForTargetApi = async (
  account: BillingAccount,
  targetType: BoostTargetType,
  targetId: string
): Promise<BoostForTarget> => {
  const res = await api.get(`/boosts/for/${targetType}/${targetId}`, as(account))
  return res.data.data
}

/** Impressions and taps, as the actor the page was loaded as. Fire and forget. */
export const postBoostEventsApi = async (
  events: BoostEvent[],
  actor: RequestActor
): Promise<void> => {
  if (events.length === 0) return
  await api.post("/boosts/events", { events }, { actor })
}
