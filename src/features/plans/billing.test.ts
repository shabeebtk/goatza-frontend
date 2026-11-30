import { AxiosError, AxiosHeaders } from "axios"
import { describe, expect, it } from "vitest"

import {
  BILLING_NETWORK_MESSAGE,
  PAYMENTS_PAUSED_MESSAGE,
  PERSON_ACCOUNT,
  accountActor,
  billingErrorCode,
  billingErrorSentence,
  billingHref,
  formatDay,
  orgAccount,
  receiptHref,
  welcomeHref,
} from "./billing"

function refusal(code: string, message: string) {
  return new AxiosError(message, "ERR_BAD_REQUEST", undefined, undefined, {
    status: 409,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message, data: { code } },
  })
}

describe("billing paths", () => {
  it("are the person's under Settings and a club's under its dashboard", () => {
    expect(billingHref(PERSON_ACCOUNT)).toBe("/settings/billing")
    expect(billingHref(orgAccount("org-1"))).toBe("/organization/admin/org-1/billing")
    expect(receiptHref(PERSON_ACCOUNT, "p1")).toBe("/settings/billing/receipts/p1")
    expect(receiptHref(orgAccount("org-1"), "p1")).toBe(
      "/organization/admin/org-1/billing/receipts/p1"
    )
  })

  it("the result screen carries a failure and its reason", () => {
    expect(welcomeHref(PERSON_ACCOUNT)).toBe("/settings/billing/welcome")
    expect(welcomeHref(PERSON_ACCOUNT, { reason: "" })).toBe(
      "/settings/billing/welcome?status=failed"
    )
    expect(welcomeHref(orgAccount("o"), { reason: "Bank said no & more" })).toBe(
      "/organization/admin/o/billing/welcome?status=failed&reason=Bank+said+no+%26+more"
    )
  })

  it("asks as the account", () => {
    expect(accountActor(PERSON_ACCOUNT)).toEqual({ type: "user" })
    expect(accountActor(orgAccount("org-1"))).toEqual({ type: "organization", id: "org-1" })
  })
})

describe("formatDay", () => {
  it("is the day in India", () => {
    expect(formatDay("2027-11-24T20:00:00Z")).toBe("25 Nov 2027")
    expect(formatDay(null)).toBe("")
    expect(formatDay("junk")).toBe("")
  })
})

describe("billingErrorSentence", () => {
  it("is the server's sentence, ours for paused payments and no answer", () => {
    expect(billingErrorSentence(refusal("use_switch", "Switch from Billing."))).toBe(
      "Switch from Billing."
    )
    expect(billingErrorCode(refusal("use_switch", "x"))).toBe("use_switch")
    expect(billingErrorSentence(refusal("payments_unavailable", "Down."))).toBe(
      PAYMENTS_PAUSED_MESSAGE
    )
    expect(billingErrorSentence(new AxiosError("Network Error", "ERR_NETWORK"))).toBe(
      BILLING_NETWORK_MESSAGE
    )
    expect(billingErrorSentence(new Error("Window would not open."))).toBe(
      "Window would not open."
    )
  })
})
