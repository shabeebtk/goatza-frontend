import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { accountKey } from "@/features/plans/billing"
import { creditsKeys } from "@/features/plans/credits/hooks/useCredits"
import type { BillingAccount } from "@/features/plans/types"

import {
  cancelBoostApi,
  getBoostApi,
  getBoostEstimateApi,
  getBoostForTargetApi,
  getBoostPricesApi,
  getBoostsApi,
  startBoostApi,
} from "../services/boosts.api"
import type {
  Boost,
  BoostEstimateParams,
  BoostStartBody,
  BoostTargetType,
  BoostsListStatus,
} from "../types"

/** Everything under ["boosts", <account>]. */
export const boostKeys = {
  all: (account: BillingAccount) => ["boosts", accountKey(account)] as const,
  prices: (account: BillingAccount) => ["boosts", accountKey(account), "prices"] as const,
  estimate: (account: BillingAccount, params: BoostEstimateParams) =>
    ["boosts", accountKey(account), "estimate", params] as const,
  list: (account: BillingAccount, status: BoostsListStatus) =>
    ["boosts", accountKey(account), "list", status] as const,
  detail: (account: BillingAccount, boostId: string) =>
    ["boosts", accountKey(account), "detail", boostId] as const,
  forTarget: (account: BillingAccount, targetType: BoostTargetType, targetId: string) =>
    ["boosts", accountKey(account), "for", targetType, targetId] as const,
}

export const ESTIMATE_DEBOUNCE_MS = 400

/**
 * Prices, the balance and whether boosts are open, for this account; 60 s.
 * Every entry point renders nothing while `boosts_open` is false, or while it
 * is unknown: a failed read is the same as closed.
 */
export function useBoostAvailability(account: BillingAccount, { enabled = true } = {}) {
  return useQuery({
    queryKey: boostKeys.prices(account),
    queryFn: () => getBoostPricesApi(account),
    enabled,
    staleTime: 60_000,
  })
}

/** `value`, once it has held still for `ms`. */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms)
    return () => window.clearTimeout(timer)
  }, [value, ms])
  return settled
}

/** The audience estimate, asked again 400 ms after the options change. The
 * last answer stays on screen while the next one comes. */
export function useBoostEstimate(
  account: BillingAccount,
  params: BoostEstimateParams,
  { enabled = true } = {}
) {
  const settled = useDebouncedValue(params, ESTIMATE_DEBOUNCE_MS)
  return useQuery({
    queryKey: boostKeys.estimate(account, settled),
    queryFn: () => getBoostEstimateApi(account, settled),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })
}

/** What an entry point shows: the target's active boost, or whether it may be boosted. */
export function useBoostForTarget(
  account: BillingAccount,
  targetType: BoostTargetType,
  targetId: string,
  { enabled = true } = {}
) {
  return useQuery({
    queryKey: boostKeys.forTarget(account, targetType, targetId),
    queryFn: () => getBoostForTargetApi(account, targetType, targetId),
    enabled: enabled && !!targetId,
    staleTime: 60_000,
  })
}

export function useBoostsList(account: BillingAccount, status: BoostsListStatus) {
  return useInfiniteQuery({
    queryKey: boostKeys.list(account, status),
    queryFn: ({ pageParam }) => getBoostsApi(account, status, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 30_000,
  })
}

export function useBoost(account: BillingAccount, boostId: string) {
  return useQuery({
    queryKey: boostKeys.detail(account, boostId),
    queryFn: () => getBoostApi(account, boostId),
    enabled: !!boostId,
    staleTime: 30_000,
  })
}

/** A start or a stop moved the balance: the boosts and the wallet go stale. */
export function invalidateAfterBoost(queryClient: QueryClient, account: BillingAccount) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: boostKeys.all(account) }),
    queryClient.invalidateQueries({ queryKey: creditsKeys.all(account) }),
  ])
}

export function useStartBoost(account: BillingAccount) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: BoostStartBody) => startBoostApi(account, body),
    onSettled: () => {
      void invalidateAfterBoost(queryClient, account)
    },
  })
}

export function useCancelBoost(account: BillingAccount) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (boostId: string) => cancelBoostApi(account, boostId),
    onSuccess: (boost) => {
      queryClient.setQueryData(boostKeys.detail(account, boost.id), boost)
    },
    onSettled: () => {
      void invalidateAfterBoost(queryClient, account)
    },
  })
}

export type BoostEntryState =
  | { state: "hidden" }
  | { state: "boost" }
  | { state: "boosted"; boost: Boost }

/**
 * What an entry point shows, as data: nothing (closed, not allowed, not
 * boostable, still asking, or a failed read), "Boost", or the active boost.
 * BoostEntry and the post's ⋯ menu both read it.
 */
export function useBoostEntryState(
  account: BillingAccount,
  targetType: BoostTargetType,
  targetId: string,
  canManage: boolean
): BoostEntryState {
  const { data: availability } = useBoostAvailability(account, { enabled: canManage })
  const open = !!availability?.boosts_open
  const { data: forTarget } = useBoostForTarget(account, targetType, targetId, {
    enabled: canManage && open,
  })
  if (!canManage || !open || !forTarget) return { state: "hidden" }
  if (forTarget.boost && forTarget.boost.status === "active") {
    return { state: "boosted", boost: forTarget.boost }
  }
  return forTarget.can_boost ? { state: "boost" } : { state: "hidden" }
}
