// @vitest-environment jsdom
/**
 * A plan refusal on ANY request opens the upgrade sheet, and the request still
 * fails: the caller's own handling runs as it always has.
 */

import { AxiosError, type InternalAxiosRequestConfig } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/core/auth/refreshManager", () => ({
  getFreshAccessToken: vi.fn(),
  SessionExpiredError: class SessionExpiredError extends Error {},
}))

import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { planErrorBody } from "@/features/plans/testing"
import { useAuthStore } from "@/store/auth.store"
import api from "./axios"

const originalAdapter = api.defaults.adapter
let status = 403
let body: unknown

beforeEach(() => {
  status = 403
  body = planErrorBody()
  api.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    throw new AxiosError("refused", "ERR_BAD_REQUEST", config, null, {
      data: body,
      status,
      statusText: "",
      headers: {},
      config,
    })
  }
  useUpgradeSheetStore.setState({ payload: null, openedAt: 0, sentence: "" })
  useAuthStore.setState({ actorType: "user", actorId: null, accessToken: "t" } as never)
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
})

const opened = () => useUpgradeSheetStore.getState().payload

describe("a plan refusal", () => {
  it("opens the sheet for plan_limit, as a server refusal, and still rejects", async () => {
    await expect(api.post("/squads/create", {})).rejects.toMatchObject({
      response: { status: 403 },
    })

    expect(opened()).toMatchObject({
      code: "plan_limit",
      feature: "org.squads",
      message: "Your plan includes 2 squads.",
      limit: 2,
      used: 2,
    })
    expect(useUpgradeSheetStore.getState().source).toBe("server")
  })

  it("opens it for plan_required", async () => {
    body = planErrorBody({
      code: "plan_required",
      feature: "org.bulk_messages",
      limit: null,
      used: null,
    })
    await expect(api.post("/recruitments/r1/applications/message", {})).rejects.toBeTruthy()
    expect(opened()).toMatchObject({ code: "plan_required", feature: "org.bulk_messages" })
  })

  it("opens it for a download, whose refusal is a blob", async () => {
    body = new Blob([JSON.stringify(planErrorBody({ feature: "org.applicant_export" }))])
    await expect(
      api.get("/recruitments/r1/applications/export", { responseType: "blob" })
    ).rejects.toMatchObject({ response: { data: body } })
    expect(opened()).toMatchObject({ feature: "org.applicant_export" })
  })

  it.each([
    ["a permission refusal", { success: false, message: "No.", data: { code: "forbidden" } }],
    ["the terms gate", { code: "TERMS_ACCEPTANCE_REQUIRED", pending_documents: ["terms"] }],
    ["DRF's own", { detail: "No." }],
  ])("ignores %s", async (_name, other) => {
    body = other
    await expect(api.post("/x", {})).rejects.toBeTruthy()
    expect(opened()).toBeNull()
  })

  it("ignores the same body on another status", async () => {
    status = 400
    await expect(api.post("/x", {})).rejects.toBeTruthy()
    expect(opened()).toBeNull()
  })
})
