"use client"

/**
 * One checkout flow, for buying, switching and resuming (Pro, and monthly
 * credits: a credits plan key goes through the same endpoints):
 *
 *   our endpoint → Razorpay's window → confirm → the result screen
 *
 * - ONE flow at a time: a second tap while one runs does nothing (`busy` is for
 *   the button: disabled, "Opening payment…").
 * - Closing Razorpay's window shows nothing: that was the person's choice.
 * - A failed payment goes to the result screen in its failed state, with
 *   Razorpay's reason.
 * - A refusal from our server toasts its sentence (`billingErrorSentence`).
 * - Confirm sends OUR subscription_id, from the start call, with the payment id
 *   and signature Razorpay returned. The id checkout returns is never sent as
 *   ours: the server checks the signature against the id it stored.
 * - A confirm that got no answer still goes to the result screen: the money may
 *   have moved, and that screen asks the server until it knows.
 */

import { useCallback, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { isAxiosError } from "axios"

import { useToast } from "@/shared/components/ui/Toast/Toast"

import { billingErrorSentence, welcomeHref } from "../billing"
import { invalidateAfterPayment } from "../hooks/useBilling"
import {
  confirmCheckoutApi,
  resumeSubscriptionApi,
  startCheckoutApi,
  switchSubscriptionApi,
} from "../services/billing.api"
import type { BillingAccount, CheckoutStart, PlanInterval, SubscriptionKind } from "../types"
import { isCheckoutRejection, openRazorpay } from "./razorpay"

export const OPENING_PAYMENT_LABEL = "Opening payment…"

/**
 * Where a flow ends instead of the result screen. The result screen waits for
 * Pro, which monthly credits never bring, so the wallet passes its own.
 */
export type CheckoutEndings = {
  /** After confirm. `answered` false: the confirm got no answer (it may still land). */
  onDone?: (answered: boolean) => void
  /** Razorpay said the payment failed, with its reason. */
  onFailed?: (reason: string) => void
}

export function useCheckout(account: BillingAccount, endings: CheckoutEndings = {}) {
  const { onDone, onFailed } = endings
  const router = useRouter()
  const queryClient = useQueryClient()
  const { show } = useToast()
  const running = useRef(false)
  const [busy, setBusy] = useState(false)

  const run = useCallback(
    async (begin: () => Promise<CheckoutStart>) => {
      if (running.current) return
      running.current = true
      setBusy(true)

      try {
        let started: CheckoutStart
        try {
          started = await begin()
        } catch (error) {
          show({ title: billingErrorSentence(error), variant: "error" })
          return
        }

        let paid
        try {
          paid = await openRazorpay(started.checkout)
        } catch (rejection) {
          if (isCheckoutRejection(rejection)) {
            if (rejection.kind === "failed") {
              if (onFailed) onFailed(rejection.reason)
              else router.push(welcomeHref(account, { reason: rejection.reason }))
            }
            return
          }
          show({ title: billingErrorSentence(rejection), variant: "error" })
          return
        }

        let answered = true
        try {
          await confirmCheckoutApi(account, {
            subscription_id: started.subscription_id,
            payment_id: paid.payment_id,
            signature: paid.signature,
          })
        } catch (error) {
          if (!isAxiosError(error) || error.response) {
            show({ title: billingErrorSentence(error), variant: "error" })
            await invalidateAfterPayment(queryClient, account)
            return
          }
          // No answer: fall through to the result screen, which polls.
          answered = false
        }

        await invalidateAfterPayment(queryClient, account)
        if (onDone) onDone(answered)
        else router.push(welcomeHref(account))
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [account, onDone, onFailed, queryClient, router, show]
  )

  const start = useCallback(
    (planKey: string, interval: PlanInterval) =>
      run(() => startCheckoutApi(account, planKey, interval)),
    [account, run]
  )
  const startSwitch = useCallback(
    (interval: PlanInterval) => run(() => switchSubscriptionApi(account, interval)),
    [account, run]
  )
  /** Resume the membership, or with `"credits"` the monthly credits. */
  const startResume = useCallback(
    (kind?: SubscriptionKind) =>
      run(() =>
        kind && kind !== "membership"
          ? resumeSubscriptionApi(account, kind)
          : resumeSubscriptionApi(account)
      ),
    [account, run]
  )

  return { busy, start, startSwitch, startResume }
}
