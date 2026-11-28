/**
 * Razorpay's own checkout (checkout.js), loaded on demand and opened for one
 * subscription.
 *
 * The script is injected ONCE: every caller shares one module-level promise. A
 * failed load forgets that promise and removes its tag, so the next tap tries
 * again instead of failing for the rest of the session.
 *
 * `openRazorpay` resolves with what Razorpay's handler returns (the payment id,
 * the subscription id and the signature) and rejects with a
 * `CheckoutRejection`: `dismissed` when the person closes the window, `failed`
 * with Razorpay's own sentence when a payment fails. Whoever confirms sends
 * THEIR OWN subscription id with the payment id and signature: the subscription
 * id checkout hands back is never trusted (the server signs against its stored
 * one).
 */

import type { RazorpayCheckoutOptions } from "../types"

export const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js"
export const RAZORPAY_LOAD_ERROR =
  "Couldn't open the payment window. Check your connection and try again."

// ── The minimal shape of checkout.js ──────────────────────────

type RazorpaySuccess = {
  razorpay_payment_id: string
  razorpay_subscription_id: string
  razorpay_signature: string
}

type RazorpayFailure = {
  error?: { code?: string; description?: string; reason?: string }
}

type RazorpayOptions = RazorpayCheckoutOptions & {
  handler: (response: RazorpaySuccess) => void
  modal: { ondismiss: () => void }
}

export interface RazorpayInstance {
  open(): void
  close?(): void
  on(event: "payment.failed", callback: (response: RazorpayFailure) => void): void
}

export type RazorpayConstructor = new (options: RazorpayOptions) => RazorpayInstance

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor
  }
}

// ── Loading the script ────────────────────────────────────────

let loading: Promise<RazorpayConstructor> | null = null

export function loadRazorpay(): Promise<RazorpayConstructor> {
  if (typeof window === "undefined") return Promise.reject(new Error(RAZORPAY_LOAD_ERROR))
  if (window.Razorpay) return Promise.resolve(window.Razorpay)
  if (loading) return loading

  loading = new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement("script")
    script.src = RAZORPAY_SCRIPT_SRC
    script.async = true

    const fail = () => {
      script.remove()
      loading = null
      reject(new Error(RAZORPAY_LOAD_ERROR))
    }

    script.onload = () => {
      if (window.Razorpay) resolve(window.Razorpay)
      else fail()
    }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return loading
}

/** For tests: forget the shared promise. */
export function resetRazorpayLoader() {
  loading = null
}

// ── Opening it ────────────────────────────────────────────────

export type CheckoutResult = {
  payment_id: string
  subscription_id: string
  signature: string
}

export type CheckoutRejection = { kind: "dismissed" } | { kind: "failed"; reason: string }

export function isCheckoutRejection(value: unknown): value is CheckoutRejection {
  if (typeof value !== "object" || value === null) return false
  const kind = (value as { kind?: unknown }).kind
  return kind === "dismissed" || kind === "failed"
}

export async function openRazorpay(options: RazorpayCheckoutOptions): Promise<CheckoutResult> {
  const Razorpay = await loadRazorpay()

  return new Promise<CheckoutResult>((resolve, reject) => {
    let settled = false
    const settle = (fn: () => void) => {
      if (settled) return
      settled = true
      fn()
    }

    const instance = new Razorpay({
      ...options,
      handler: (response) =>
        settle(() =>
          resolve({
            payment_id: response.razorpay_payment_id,
            subscription_id: response.razorpay_subscription_id,
            signature: response.razorpay_signature,
          })
        ),
      modal: {
        ondismiss: () => settle(() => reject({ kind: "dismissed" } satisfies CheckoutRejection)),
      },
    })

    instance.on("payment.failed", (response) => {
      settle(() =>
        reject({
          kind: "failed",
          reason: response?.error?.description ?? "",
        } satisfies CheckoutRejection)
      )
      // The result screen says what happened; Razorpay's window goes.
      instance.close?.()
    })

    instance.open()
  })
}
