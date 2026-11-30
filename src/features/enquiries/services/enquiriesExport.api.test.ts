/**
 * The enquiries download: the query string from the filters plus the range,
 * made as the ORG with a Blob response, the server's filename, and a refusal's
 * Blob body read back into JSON.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

import { isPlanError } from "@/features/plans/planErrors"
import { planErrorBody } from "@/features/plans/testing"

const mocks = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get } }))

import { buildExportParams, downloadEnquiriesApi, filenameFromDisposition, getInboxApi } from "./enquiries.api"

beforeEach(() => {
  mocks.get.mockReset()
})

describe("buildExportParams", () => {
  it("sends only what is set", () => {
    expect(buildExportParams({})).toEqual({})
    expect(
      buildExportParams({
        status: "contacted",
        program_id: "p1",
        location_id: "",
        from: "2026-11-01",
        to: "2026-11-30",
      })
    ).toEqual({ status: "contacted", program_id: "p1", from: "2026-11-01", to: "2026-11-30" })
    // The follow-ups view: every status.
    expect(buildExportParams({ status: null, location_id: "l1" })).toEqual({ location_id: "l1" })
  })
})

describe("downloadEnquiriesApi", () => {
  it("asks as the org for a Blob and keeps the server's filename", async () => {
    const blob = new Blob(["xlsx"])
    mocks.get.mockResolvedValue({
      data: blob,
      headers: { "content-disposition": 'attachment; filename="enquiries-thrissur_tigers-2026-12-03.xlsx"' },
    })

    const result = await downloadEnquiriesApi("org-1", { status: "new", from: "2026-12-01" })

    expect(mocks.get).toHaveBeenCalledWith("/enquiries/export", {
      actor: { type: "organization", id: "org-1" },
      params: { status: "new", from: "2026-12-01" },
      responseType: "blob",
    })
    expect(result).toEqual({ blob, filename: "enquiries-thrissur_tigers-2026-12-03.xlsx" })
  })

  it("falls back to enquiries-<today>.xlsx without a disposition", async () => {
    mocks.get.mockResolvedValue({ data: new Blob(["x"]), headers: {} })
    const { filename } = await downloadEnquiriesApi("org-1", {})
    expect(filename).toMatch(/^enquiries-\d{4}-\d{2}-\d{2}\.xlsx$/)
  })

  it("reads a refusal's Blob back into JSON, so a plan refusal is recognised", async () => {
    const body = planErrorBody({
      code: "plan_required",
      feature: "org.enquiry_tools",
      message: "Enquiry export + reminders isn't included in your plan.",
      limit: null,
      used: null,
    })
    mocks.get.mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: new Blob([JSON.stringify(body)], { type: "application/json" }) },
    })

    const err = await downloadEnquiriesApi("org-1", {}).catch((error: unknown) => error)
    expect((err as { response: { data: unknown } }).response.data).toEqual(body)
    expect(isPlanError(err)).toBe(true)
  })

  it("parses the filename forms a server sends", () => {
    expect(filenameFromDisposition('attachment; filename="a b.xlsx"')).toBe("a b.xlsx")
    expect(filenameFromDisposition("attachment; filename*=UTF-8''enq%C3%A9.xlsx")).toBe("enqé.xlsx")
    expect(filenameFromDisposition(undefined)).toBeNull()
  })
})

describe("getInboxApi", () => {
  it("asks for every status with follow_up=due in the follow-ups view", async () => {
    mocks.get.mockResolvedValue({ data: { data: { items: [], next_cursor: null, counts: {} } } })
    await getInboxApi("org-1", { status: null, follow_up: "due" })
    expect(mocks.get).toHaveBeenCalledWith("/enquiries/inbox", {
      actor: { type: "organization", id: "org-1" },
      params: { follow_up: "due" },
    })
  })
})
