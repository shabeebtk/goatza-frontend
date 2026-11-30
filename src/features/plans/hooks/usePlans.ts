import { useQuery } from "@tanstack/react-query"

import type { RequestActor } from "@/core/api/axios"
import { useAuthStore } from "@/store/auth.store"

import { getEntitlementsApi } from "../services/plans.api"
import type { EntitlementFeature, Entitlements } from "../types"

export const planKeys = {
  all: ["plans"] as const,
  entitlements: (actorType: string, actorId: string | null | undefined) =>
    ["plans", "entitlements", actorType, actorId ?? ""] as const,
}

/**
 * The plan of whoever the app is acting as right now: the person, or the org.
 *
 * Keyed by the account, so switching accounts is another entry and never the
 * last one's answer. A person's key is their own id (the store's actorId is null
 * for them), so two people signing in on one phone don't share it either.
 */
export function useEntitlements({ enabled = true }: { enabled?: boolean } = {}) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const actorType = useAuthStore((s) => s.actorType)
  const actorId = useAuthStore((s) => s.actorId)
  const userId = useAuthStore((s) => s.user?.id)

  const isOrg = actorType === "organization"
  const accountId = isOrg ? actorId : userId
  const actor: RequestActor =
    isOrg && actorId ? { type: "organization", id: actorId } : { type: "user" }

  return useQuery({
    queryKey: planKeys.entitlements(actorType, accountId),
    queryFn: () => getEntitlementsApi(actor),
    enabled: enabled && isAuthenticated && !!accountId,
    staleTime: 60_000,
  })
}

/** One feature out of the entitlements; undefined until they are there. */
export function featureOf(
  entitlements: Entitlements | null | undefined,
  key: string
): EntitlementFeature | undefined {
  return entitlements?.features.find((feature) => feature.key === key)
}
