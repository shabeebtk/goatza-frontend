import { describe, expect, it } from "vitest"

import {
  audienceFromParam,
  countWithUnit,
  formatRupees,
  perMonthOfYear,
  pricingHref,
  yearlySaving,
} from "./format"
import { publicPlans } from "./testing"

describe("formatRupees", () => {
  it("groups the Indian way", () => {
    expect(formatRupees(9900)).toBe("₹99")
    expect(formatRupees(99900)).toBe("₹999")
    expect(formatRupees(799900)).toBe("₹7,999")
    expect(formatRupees(12_345_600)).toBe("₹1,23,456")
    expect(formatRupees(0)).toBe("₹0")
  })

  it("keeps paise only when there are any", () => {
    expect(formatRupees(9950)).toBe("₹99.50")
  })
})

describe("a year against twelve months", () => {
  const [, playerPro] = publicPlans().plans.person
  const [, clubPro] = publicPlans().plans.organization

  it("rounds the saving down", () => {
    expect(yearlySaving(playerPro)).toBe(32) // 32.7
    expect(yearlySaving(clubPro)).toBe(33) // 33.2
  })

  it("is null with nothing to compare, or nothing saved", () => {
    expect(yearlySaving(null)).toBeNull()
    expect(yearlySaving({ prices: [playerPro.prices[0]] })).toBeNull()
    expect(yearlySaving({ prices: [playerPro.prices[1]] })).toBeNull()
    expect(
      yearlySaving({
        prices: [
          { currency: "INR", interval: "month", amount: 100 },
          { currency: "INR", interval: "year", amount: 1200 },
        ],
      })
    ).toBeNull()
  })

  it("reads as a month's, to the nearest rupee", () => {
    expect(perMonthOfYear(79900)).toBe("₹67")
    expect(perMonthOfYear(799900)).toBe("₹667")
  })
})

describe("countWithUnit", () => {
  it.each([
    [2, "trials", "2 trials"],
    [1, "trials", "1 trial"],
    [1, "branches", "1 branch"],
    [10, "branches", "10 branches"],
    [1, "days", "1 day"],
    [0, "credits", "0 credits"],
    [3, "", "3"],
  ])("%i %s → %s", (count, unit, expected) => {
    expect(countWithUnit(count, unit)).toBe(expected)
  })
})

describe("the pricing link", () => {
  it("goes both ways", () => {
    expect(pricingHref("person")).toBe("/pricing?for=player")
    expect(pricingHref("organization")).toBe("/pricing?for=club")
    expect(audienceFromParam("player")).toBe("person")
    expect(audienceFromParam("club")).toBe("organization")
    expect(audienceFromParam("scout")).toBeNull()
    expect(audienceFromParam(undefined)).toBeNull()
  })
})
