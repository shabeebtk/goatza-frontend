// @vitest-environment jsdom
/**
 * Razorpay's checkout.js: injected once, a failed load can be tried again, and
 * the window's three endings — paid, closed, failed — come back as one promise.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { RazorpayCheckoutOptions, RazorpayOrderOptions } from "../types"
import {
  RAZORPAY_LOAD_ERROR,
  RAZORPAY_SCRIPT_SRC,
  isCheckoutRejection,
  loadRazorpay,
  openRazorpay,
  resetRazorpayLoader,
  type RazorpayConstructor,
} from "./razorpay"

const OPTIONS: RazorpayCheckoutOptions = {
  key: "rzp_test_publickey",
  subscription_id: "sub_123",
  name: "Goatza",
  description: "Player Pro · Monthly",
  prefill: { name: "Asha", email: "asha@example.com" },
  notes: { goatza_subscription_id: "ours-1" },
  theme: { color: "#00b562" },
}

const ORDER_OPTIONS: RazorpayOrderOptions = {
  key: "rzp_test_publickey",
  order_id: "order_123",
  amount: 49900,
  currency: "INR",
  name: "Goatza",
  description: "Credits · 550 (500 + 50 bonus)",
  prefill: { name: "Asha" },
  notes: { goatza_purchase_id: "ours-p1" },
  theme: { color: "#00b562" },
}

const scripts = () =>
  Array.from(document.head.querySelectorAll<HTMLScriptElement>("script")).filter(
    (script) => script.src === RAZORPAY_SCRIPT_SRC
  )

type Captured = {
  options: Record<string, unknown> & {
    handler: (response: Record<string, string>) => void
    modal: { ondismiss: () => void }
  }
  failed?: (response: unknown) => void
  open: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
}

/** A fake window.Razorpay that hands back what it was given. */
function installFakeRazorpay(): { last: () => Captured } {
  const made: Captured[] = []
  const Fake = vi.fn(function (this: unknown, options: Captured["options"]) {
    const captured: Captured = { options, open: vi.fn(), close: vi.fn() }
    made.push(captured)
    return {
      open: captured.open,
      close: captured.close,
      on: (_event: string, callback: (response: unknown) => void) => {
        captured.failed = callback
      },
    }
  }) as unknown as RazorpayConstructor
  window.Razorpay = Fake
  return { last: () => made[made.length - 1] }
}

beforeEach(() => {
  resetRazorpayLoader()
  delete window.Razorpay
  scripts().forEach((script) => script.remove())
})

afterEach(() => {
  delete window.Razorpay
})

describe("loadRazorpay", () => {
  it("injects the script once, however many ask", async () => {
    const first = loadRazorpay()
    const second = loadRazorpay()
    expect(scripts()).toHaveLength(1)
    expect(scripts()[0].async).toBe(true)

    installFakeRazorpay()
    scripts()[0].dispatchEvent(new Event("load"))
    const [a, b] = await Promise.all([first, second])
    expect(a).toBe(window.Razorpay)
    expect(b).toBe(window.Razorpay)

    // Already there: nothing more is injected.
    await loadRazorpay()
    expect(scripts()).toHaveLength(1)
  })

  it("rejects on a load error, and a later try works", async () => {
    const failing = loadRazorpay()
    scripts()[0].dispatchEvent(new Event("error"))
    await expect(failing).rejects.toThrow(RAZORPAY_LOAD_ERROR)
    expect(scripts()).toHaveLength(0)

    const retry = loadRazorpay()
    expect(scripts()).toHaveLength(1)
    installFakeRazorpay()
    scripts()[0].dispatchEvent(new Event("load"))
    await expect(retry).resolves.toBe(window.Razorpay)
  })

  it("rejects when the script loads without Razorpay in it", async () => {
    const loading = loadRazorpay()
    scripts()[0].dispatchEvent(new Event("load"))
    await expect(loading).rejects.toThrow(RAZORPAY_LOAD_ERROR)
  })
})

describe("openRazorpay", () => {
  it("passes the options through and resolves with the handler's answer", async () => {
    const fake = installFakeRazorpay()
    const paying = openRazorpay(OPTIONS)
    await vi.waitFor(() => expect(fake.last()).toBeTruthy())

    const { options, open } = fake.last()
    expect(open).toHaveBeenCalledTimes(1)
    expect(options).toMatchObject(OPTIONS)

    options.handler({
      razorpay_payment_id: "pay_1",
      razorpay_subscription_id: "sub_123",
      razorpay_signature: "sig",
    })
    await expect(paying).resolves.toEqual({
      payment_id: "pay_1",
      subscription_id: "sub_123",
      signature: "sig",
    })
  })

  it("order mode resolves with the order's fields", async () => {
    const fake = installFakeRazorpay()
    const paying = openRazorpay(ORDER_OPTIONS)
    await vi.waitFor(() => expect(fake.last()).toBeTruthy())

    const { options } = fake.last()
    expect(options).toMatchObject(ORDER_OPTIONS)
    expect(options).not.toHaveProperty("subscription_id")

    options.handler({
      razorpay_payment_id: "pay_9",
      razorpay_order_id: "order_123",
      razorpay_signature: "sig_9",
    })
    await expect(paying).resolves.toEqual({
      payment_id: "pay_9",
      order_id: "order_123",
      signature: "sig_9",
    })
  })

  it("order mode fails and closes the same way", async () => {
    const fake = installFakeRazorpay()
    const paying = openRazorpay(ORDER_OPTIONS)
    await vi.waitFor(() => expect(fake.last()).toBeTruthy())
    fake.last().failed?.({ error: { description: "UPI request expired" } })
    await expect(paying).rejects.toEqual({ kind: "failed", reason: "UPI request expired" })
    expect(fake.last().close).toHaveBeenCalled()
  })

  it("rejects as dismissed when the window is closed", async () => {
    const fake = installFakeRazorpay()
    const paying = openRazorpay(OPTIONS)
    await vi.waitFor(() => expect(fake.last()).toBeTruthy())

    fake.last().options.modal.ondismiss()
    const rejection = await paying.catch((error: unknown) => error)
    expect(rejection).toEqual({ kind: "dismissed" })
    expect(isCheckoutRejection(rejection)).toBe(true)
  })

  it("rejects as failed with Razorpay's reason, and closes the window", async () => {
    const fake = installFakeRazorpay()
    const paying = openRazorpay(OPTIONS)
    await vi.waitFor(() => expect(fake.last()).toBeTruthy())

    fake.last().failed?.({ error: { code: "BAD_REQUEST_ERROR", description: "Payment declined by bank" } })
    await expect(paying).rejects.toEqual({ kind: "failed", reason: "Payment declined by bank" })
    expect(fake.last().close).toHaveBeenCalled()

    // A dismiss after the failure changes nothing.
    fake.last().options.modal.ondismiss()
  })

  it("rejects with the load error when the script cannot load", async () => {
    const paying = openRazorpay(OPTIONS)
    scripts()[0].dispatchEvent(new Event("error"))
    await expect(paying).rejects.toThrow(RAZORPAY_LOAD_ERROR)
    expect(isCheckoutRejection(await paying.catch((e: unknown) => e))).toBe(false)
  })
})
