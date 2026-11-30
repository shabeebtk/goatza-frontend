import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { QueryClient } from "@tanstack/react-query"

import { accountKey } from "../billing"
import {
  cancelSubscriptionApi,
  getBillingSummaryApi,
  getPaymentsApi,
  getReceiptApi,
} from "../services/billing.api"
import type { BillingAccount, BillingSummary } from "../types"
import { planKeys } from "./usePlans"

/** Everything billing caches, per account, under ["billing", <account>]. */
export const billingKeys = {
  all: ["billing"] as const,
  account: (account: BillingAccount) => ["billing", accountKey(account)] as const,
  summary: (account: BillingAccount) => ["billing", accountKey(account), "summary"] as const,
  payments: (account: BillingAccount) => ["billing", accountKey(account), "payments"] as const,
  receipt: (account: BillingAccount, id: string) =>
    ["billing", accountKey(account), "receipt", id] as const,
}

/**
 * After money moved (a confirm, a cancel): the account's billing, and every plan
 * answer, because the plan and its limits may have changed with it.
 */
export function invalidateAfterPayment(queryClient: QueryClient, account: BillingAccount) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: billingKeys.account(account) }),
    queryClient.invalidateQueries({ queryKey: planKeys.all }),
  ])
}

export function useBillingSummary(
  account: BillingAccount,
  options: {
    enabled?: boolean
    refetchInterval?: number | false | ((data: BillingSummary | undefined) => number | false)
  } = {}
) {
  const { enabled = true, refetchInterval } = options
  return useQuery({
    queryKey: billingKeys.summary(account),
    queryFn: () => getBillingSummaryApi(account),
    enabled,
    staleTime: 30_000,
    refetchInterval:
      typeof refetchInterval === "function"
        ? (query) => refetchInterval(query.state.data)
        : refetchInterval,
  })
}

/** The receipts, newest first, 20 a page. */
export function usePayments(account: BillingAccount, { enabled = true }: { enabled?: boolean } = {}) {
  return useInfiniteQuery({
    queryKey: billingKeys.payments(account),
    queryFn: ({ pageParam }) => getPaymentsApi(account, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled,
    staleTime: 30_000,
  })
}

export function useReceipt(account: BillingAccount, paymentId: string) {
  return useQuery({
    queryKey: billingKeys.receipt(account, paymentId),
    queryFn: () => getReceiptApi(account, paymentId),
    staleTime: 5 * 60_000,
  })
}

/** Cancel at the end of the paid period. The summary it answers goes straight in. */
export function useCancelSubscription(account: BillingAccount) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => cancelSubscriptionApi(account),
    onSuccess: (summary) => {
      queryClient.setQueryData(billingKeys.summary(account), summary)
      void invalidateAfterPayment(queryClient, account)
    },
  })
}
