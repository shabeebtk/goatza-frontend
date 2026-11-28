import { fetchPublic } from "@/features/profile/services/publicProfile.api"

import type { PublicPlans } from "../types"

/**
 * The pricing page's data, read anonymously on the server.
 *
 * Its own file, apart from plans.api.ts: that one imports the axios instance,
 * which reads a store that is a module-level singleton on the server (see
 * publicProfile.api.ts). The same split as squads and the org page.
 */

/** Matches the endpoint's own cache. */
export const PLANS_REVALIDATE_SECONDS = 300

/** The public plans, or null when there was no usable answer. */
export async function fetchPublicPlans(): Promise<PublicPlans | null> {
  const result = await fetchPublic<PublicPlans>("/public/billing/plans", {
    revalidate: PLANS_REVALIDATE_SECONDS,
  })
  return result.status === "ok" ? result.data : null
}
