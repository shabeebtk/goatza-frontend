import api, { type RequestActor } from "@/core/api/axios"

import type { Entitlements } from "../types"

/** What the given account's plan includes, and how much of it is used. */
export const getEntitlementsApi = async (actor: RequestActor): Promise<Entitlements> => {
  const res = await api.get("/billing/entitlements", { actor })
  return res.data.data
}
