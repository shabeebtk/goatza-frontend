"use client"

/**
 * Buying a credit pack:
 *
 *   our endpoint (an order) → Razorpay's window (order mode) → confirm → a toast
 *
 * - ONE flow at a time: a second tap while one runs does nothing. `busyKey` is
 *   the pack whose button reads "Opening payment…".
 * - Closing Razorpay's window does nothing: that was the person's choice.
 * - A failed payment calls `onFailed(reason)`: the wallet shows its result
 *   sheet (BillingResult's failed state).
 * - Confirm sends OUR `purchase_id`, from the start call, with the payment id
 *   and signature Razorpay returned. The order id checkout hands back is never
 *   sent: the server checks the signature against the order id it stored.
 * - Paid → "{total} credits added", the wallet replaced by the confirm's answer.
 *   A confirm that says the payment is still being confirmed, or got no answer
 *   at all, says "Payment received. Your credits will appear in a moment." and
 *   calls `onPending()`: the wallet polls.
 * - A refusal from our server toasts its sentence (`billingErrorSentence`).
 */

import { useCallback, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { isAxiosError } from "axios"

import { useToast } from "@/shared/components/ui/Toast/Toast"

import { billingErrorSentence } from "../billing"
import { isCheckoutRejection, openRazorpay } from "../checkout/razorpay"
import { invalidateAfterPayment } from "../hooks/useBilling"
import type { BillingAccount } from "../types"
import { PAYMENT_RECEIVED_PENDING, creditsAddedTitle, walletOf } from "./credits"
import { creditsKeys } from "./hooks/useCredits"
import { confirmPackCheckoutApi, startPackCheckoutApi } from "./services/credits.api"
import type { CreditPack, PackCheckoutStart, Wallet } from "./types"

export function usePackCheckout(
  account: BillingAccount,
  {
    onPending,
    onFailed,
  }: {
    /** The money may have moved and no lot is known yet: poll the wallet. */
    onPending?: () => void
    /** Razorpay said the payment failed, with its reason. */
    onFailed?: (reason: string) => void
  } = {}
) {
  const queryClient = useQueryClient()
  const { show } = useToast()
  const running = useRef(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const buy = useCallback(
    async (pack: CreditPack) => {
      if (running.current) return
      running.current = true
      setBusyKey(pack.key)

      try {
        let started: PackCheckoutStart
        try {
          started = await startPackCheckoutApi(account, pack.key)
        } catch (error) {
          show({ title: billingErrorSentence(error), variant: "error" })
          return
        }

        let paid
        try {
          paid = await openRazorpay(started.checkout)
        } catch (rejection) {
          if (isCheckoutRejection(rejection)) {
            if (rejection.kind === "failed") onFailed?.(rejection.reason)
            return
          }
          show({ title: billingErrorSentence(rejection), variant: "error" })
          return
        }

        try {
          const answer = await confirmPackCheckoutApi(account, {
            purchase_id: started.purchase_id,
            payment_id: paid.payment_id,
            signature: paid.signature,
          })
          const lot = answer.lot
          queryClient.setQueryData<Wallet>(creditsKeys.wallet(account), walletOf(answer))
          if (lot) {
            show({ title: creditsAddedTitle(lot.credits_total), variant: "success" })
          } else {
            show({ title: PAYMENT_RECEIVED_PENDING, variant: "info" })
            onPending?.()
          }
        } catch (error) {
          if (!isAxiosError(error) || error.response) {
            show({ title: billingErrorSentence(error), variant: "error" })
          } else {
            // No answer: the payment may well have landed.
            show({ title: PAYMENT_RECEIVED_PENDING, variant: "info" })
            onPending?.()
          }
        }

        await invalidateAfterPayment(queryClient, account)
      } finally {
        running.current = false
        setBusyKey(null)
      }
    },
    [account, onFailed, onPending, queryClient, show]
  )

  return { buy, busyKey, busy: busyKey !== null }
}
