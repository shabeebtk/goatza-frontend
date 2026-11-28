// @vitest-environment jsdom
/**
 * A plan refusal is told apart by the code INSIDE the envelope, and by nothing
 * else: every other 403 in the app has its own handling.
 */

import { AxiosError, type InternalAxiosRequestConfig } from "axios"
import { describe, expect, it } from "vitest"

import { isPlanError, planErrorPayload, planErrorPayloadFromBlob } from "./planErrors"
import { planError, planErrorBody } from "./testing"

const config = {} as InternalAxiosRequestConfig

function refusal(data: unknown, status = 403) {
  return new AxiosError("refused", "ERR_BAD_REQUEST", config, null, {
    data,
    status,
    statusText: "",
    headers: {},
    config,
  })
}

describe("planErrorPayload", () => {
  it("reads a limit and a missing switch", () => {
    expect(planErrorPayload(refusal(planErrorBody()))).toEqual(planError())

    const required = planErrorBody({ code: "plan_required", limit: null, used: null })
    expect(planErrorPayload(refusal(required))).toMatchObject({
      code: "plan_required",
      limit: null,
      used: null,
    })
  })

  it.each([
    ["a permission refusal", { success: false, message: "No.", data: { code: "forbidden" } }],
    ["the terms gate, whose code is one level up", { code: "TERMS_ACCEPTANCE_REQUIRED" }],
    ["a code one level up", { code: "plan_limit" }],
    ["DRF's own refusal", { detail: "You are not part of this organization" }],
    ["an empty body", ""],
    ["nothing", undefined],
  ])("is null for %s", (_name, body) => {
    expect(planErrorPayload(refusal(body))).toBeNull()
  })

  it("is null for another status, a network failure and anything else thrown", () => {
    expect(planErrorPayload(refusal(planErrorBody(), 400))).toBeNull()
    expect(planErrorPayload(new AxiosError("Network Error"))).toBeNull()
    expect(planErrorPayload(new Error("bug"))).toBeNull()
    expect(isPlanError(refusal(planErrorBody()))).toBe(true)
    expect(isPlanError(null)).toBe(false)
  })

  it("survives a body with pieces missing", () => {
    expect(planErrorPayload(refusal({ data: { code: "plan_limit" } }))).toEqual({
      code: "plan_limit",
      message: "This isn't included in your plan.",
      feature: "",
      feature_name: "This",
      audience: "person",
      limit: null,
      used: null,
      plan: { key: "", name: "Free" },
      upgrade: null,
      pricing_visible: false,
      subscriptions_open: false,
    })
  })

  it("keeps the sentence from the field errors when the message is missing", () => {
    const body = planErrorBody()
    const withoutMessage = { success: body.success, data: body.data }
    expect(planErrorPayload(refusal(withoutMessage))?.message).toBe("Your plan includes 2 squads.")
  })
})

describe("planErrorPayloadFromBlob", () => {
  it("reads a download's refusal and leaves the error as it was", async () => {
    const blob = new Blob([JSON.stringify(planErrorBody())], { type: "application/json" })
    const err = refusal(blob)

    expect(await planErrorPayloadFromBlob(err)).toEqual(planError())
    expect(err.response?.data).toBe(blob)
    expect(planErrorPayload(err)).toBeNull()
  })

  it("is null for a blob that isn't ours, and for anything but a blob", async () => {
    expect(await planErrorPayloadFromBlob(refusal(new Blob(["<html>"])))).toBeNull()
    expect(await planErrorPayloadFromBlob(refusal(planErrorBody()))).toBeNull()
    expect(await planErrorPayloadFromBlob(new Error("bug"))).toBeNull()
  })
})
