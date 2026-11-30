// @vitest-environment jsdom
/**
 * Credits' words and numbers, and the wallet's polling after a payment.
 */

import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  KIND_LABEL,
  SOURCE_LABEL,
  expiringLine,
  formatCredits,
  monthlyLine,
  packSplit,
  planLine,
  signedCredits,
  stopMonthlyMessage,
  walletOf,
} from "./credits"
import { WALLET_POLL_FOR_MS, WALLET_POLL_MS, useWalletPolling } from "./hooks/useCredits"
import { lot, wallet } from "./testing"

describe("the words", () => {
  it("counts the Indian way and signs amounts without colour", () => {
    expect(formatCredits(1200)).toBe("1,200")
    expect(formatCredits(150000)).toBe("1,50,000")
    expect(signedCredits(550)).toBe("+550")
    expect(signedCredits(-1200)).toBe("−1,200")
    expect(signedCredits(0)).toBe("0")
  })

  it("names every source and kind", () => {
    expect(SOURCE_LABEL).toEqual({
      pack: "From a pack",
      autopay: "Monthly credits",
      pro_monthly: "Pro monthly",
      grant: "From Goatza",
    })
    expect(Object.values(KIND_LABEL)).toEqual(["Added", "Spent", "Expired", "Refunded", "Removed"])
  })

  it("says a pack's bonus, a plan's month and what expires", () => {
    expect(packSplit({ credits: 500, bonus_credits: 50 })).toBe("500 + 50 bonus")
    expect(packSplit({ credits: 100, bonus_credits: 0 })).toBe("")
    expect(
      planLine({ key: "k", name: "n", monthly_credits: 300, amount: 24900, currency: "INR" })
    ).toBe("300 credits every month · ₹249/month")
    expect(expiringLine(wallet())).toBe("")
    expect(
      expiringLine(wallet({ expiring_soon: { credits: 40, expires_at: "2026-12-12T06:00:00Z" } }))
    ).toBe("40 expire on 12 Dec 2026")
  })

  it("says Pro's monthly credits and the stop question", () => {
    expect(monthlyLine({ credits: 50, next_grant_at: "2027-01-12T06:00:00Z" })).toBe(
      "Pro adds 50 credits every month. Next: 12 Jan 2027. They last one month."
    )
    expect(monthlyLine({ credits: 200, next_grant_at: null })).toBe(
      "Pro adds 200 credits every month. They last one month."
    )
    expect(stopMonthlyMessage("28 Dec 2026")).toBe(
      "You keep the credits you have; no more will arrive after 28 Dec 2026."
    )
  })

  it("keeps the wallet part of a confirm's answer", () => {
    const answer = { ...wallet({ balance: 550 }), purchase: { id: "p", status: "paid" }, lot: lot() }
    const kept = walletOf(answer)
    expect(kept).toEqual(wallet({ balance: 550 }))
    expect("lot" in kept).toBe(false)
  })
})

describe("useWalletPolling", () => {
  afterEach(() => vi.useRealTimers())

  it("asks every 3 s for 60 s, or until the balance grows", () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useWalletPolling())
    expect(result.current.refetchInterval(wallet())).toBe(false)

    act(() => result.current.start(100))
    expect(result.current.refetchInterval(wallet({ balance: 100 }))).toBe(WALLET_POLL_MS)
    expect(result.current.refetchInterval(wallet({ balance: 650 }))).toBe(false)
    // Over once it has grown.
    expect(result.current.refetchInterval(wallet({ balance: 100 }))).toBe(false)

    act(() => result.current.start(100))
    vi.advanceTimersByTime(WALLET_POLL_FOR_MS + 1)
    expect(result.current.refetchInterval(wallet({ balance: 100 }))).toBe(false)
  })
})
