import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useRef } from "react"

import { accountKey } from "../../billing"
import { invalidateAfterPayment } from "../../hooks/useBilling"
import { cancelSubscriptionApi } from "../../services/billing.api"
import type { BillingAccount } from "../../types"
import { getCreditHistoryApi, getWalletApi } from "../services/credits.api"
import type { Wallet } from "../types"

/**
 * Credits cache under the account's billing keys, ["billing", <account>,
 * "credits"], so `invalidateAfterPayment` (which every purchase, confirm,
 * cancel and resume calls) refreshes the wallet with the rest of billing.
 */
export const creditsKeys = {
  all: (account: BillingAccount) => ["billing", accountKey(account), "credits"] as const,
  wallet: (account: BillingAccount) =>
    ["billing", accountKey(account), "credits", "wallet"] as const,
  history: (account: BillingAccount) =>
    ["billing", accountKey(account), "credits", "history"] as const,
}

export function useWallet(
  account: BillingAccount,
  options: {
    enabled?: boolean
    refetchInterval?: (wallet: Wallet | undefined) => number | false
  } = {}
) {
  const { enabled = true, refetchInterval } = options
  return useQuery({
    queryKey: creditsKeys.wallet(account),
    queryFn: () => getWalletApi(account),
    enabled,
    staleTime: 30_000,
    refetchInterval: refetchInterval ? (query) => refetchInterval(query.state.data) : undefined,
  })
}

/** The ledger, newest first, 20 a page. */
export function useCreditHistory(account: BillingAccount, { enabled = true } = {}) {
  return useInfiniteQuery({
    queryKey: creditsKeys.history(account),
    queryFn: ({ pageParam }) => getCreditHistoryApi(account, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled,
    staleTime: 30_000,
  })
}

/** Stop the monthly credits at the end of the paid period. */
export function useCancelMonthlyCredits(account: BillingAccount) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => cancelSubscriptionApi(account, "credits"),
    onSuccess: () => {
      void invalidateAfterPayment(queryClient, account)
    },
  })
}

export const WALLET_POLL_MS = 3_000
export const WALLET_POLL_FOR_MS = 60_000

/**
 * After a payment the server hasn't confirmed yet: ask for the wallet every 3 s
 * for 60 s, or until the balance has grown. `refetchInterval` is the query's
 * (stable); `start(fromBalance)` begins a round, and the refetch every payment
 * already triggers is what puts the interval back on.
 */
export function useWalletPolling() {
  const deadline = useRef<number | null>(null)
  const from = useRef(0)

  const start = useCallback((fromBalance: number) => {
    deadline.current = Date.now() + WALLET_POLL_FOR_MS
    from.current = fromBalance
  }, [])

  const refetchInterval = useCallback((wallet: Wallet | undefined): number | false => {
    if (deadline.current === null) return false
    if (Date.now() >= deadline.current || (wallet && wallet.balance > from.current)) {
      deadline.current = null
      return false
    }
    return WALLET_POLL_MS
  }, [])

  return { start, refetchInterval }
}
