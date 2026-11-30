import api from "@/core/api/axios"

import { dayValue } from "../followUp"

import type {
  EnquiryAlerts,
  EnquiryDetail,
  EnquiryExportFilters,
  InboxFilters,
  InboxPage,
  UpdateEnquiryBody,
} from "../types"

// The inbox belongs to the ORG: every call names it (asOrg), like squads and the
// page editor, so a screen that outlives an account switch reads the right one.
const asOrg = (orgId: string) => ({ actor: { type: "organization" as const, id: orgId } })

// The email switch belongs to the PERSON, whatever account is active: it is
// their inbox the emails land in. The org is named in the call instead. A 404
// means they don't hold enquiries.manage at that org (any more).
const asPerson = { actor: { type: "user" as const } }

// ── The inbox (enquiries.manage) ──────────────────────────────

export const getInboxApi = async (
  orgId: string,
  { status, program_id, location_id, follow_up, cursor }: InboxFilters & { cursor?: string | null }
): Promise<InboxPage> => {
  const res = await api.get("/enquiries/inbox", {
    ...asOrg(orgId),
    params: {
      // No status: every status (the "Follow-ups due" view).
      ...(status ? { status } : {}),
      ...(program_id ? { program_id } : {}),
      ...(location_id ? { location_id } : {}),
      ...(follow_up ? { follow_up } : {}),
      ...(cursor ? { cursor } : {}),
    },
  })
  return res.data.data
}

export const getEnquiryApi = async (orgId: string, enquiryId: string): Promise<EnquiryDetail> => {
  const res = await api.get(`/enquiries/${enquiryId}`, asOrg(orgId))
  return res.data.data
}

export const updateEnquiryApi = async (
  orgId: string,
  enquiryId: string,
  body: UpdateEnquiryBody
): Promise<EnquiryDetail> => {
  const res = await api.patch(`/enquiries/${enquiryId}`, body, asOrg(orgId))
  return res.data.data
}

export const getUnreadCountApi = async (orgId: string): Promise<{ new: number }> => {
  const res = await api.get("/enquiries/inbox/unread-count", asOrg(orgId))
  return res.data.data
}

// ── The download (enquiries.manage, then Pro: org.enquiry_tools) ──

/** The query string of a download: only what is set, nothing empty. */
export function buildExportParams(filters: EnquiryExportFilters): Record<string, string> {
  const params: Record<string, string> = {}
  if (filters.status) params.status = filters.status
  if (filters.program_id) params.program_id = filters.program_id
  if (filters.location_id) params.location_id = filters.location_id
  if (filters.from) params.from = filters.from
  if (filters.to) params.to = filters.to
  return params
}

/** `attachment; filename="x.xlsx"` → "x.xlsx". Null when there is none. */
export function filenameFromDisposition(header: unknown): string | null {
  if (typeof header !== "string") return null
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header)
  return match ? decodeURIComponent(match[1].trim()) : null
}

/**
 * An axios error whose body is a Blob (a download's refusal is one too), with
 * the Blob swapped for its parsed JSON, so the caller reads the server's
 * sentence and code like any other error. The upgrade sheet for a plan refusal
 * has already been opened by the axios interceptor from the Blob itself.
 */
async function withBlobErrorBody(err: unknown): Promise<unknown> {
  const response = (err as { response?: { data?: unknown } })?.response
  if (!response || !(response.data instanceof Blob)) return err
  try {
    response.data = JSON.parse(await response.data.text())
  } catch {
    // Not JSON (a proxy's page): left as it was.
  }
  return err
}

/**
 * GET /enquiries/export as the ORG: an .xlsx of the org's enquiries, newest
 * first, at most 5,000 rows. The filename is the server's
 * (enquiries-<org>-<date>.xlsx), else enquiries-<today>.xlsx.
 */
export const downloadEnquiriesApi = async (
  orgId: string,
  filters: EnquiryExportFilters
): Promise<{ blob: Blob; filename: string }> => {
  try {
    const res = await api.get("/enquiries/export", {
      ...asOrg(orgId),
      params: buildExportParams(filters),
      responseType: "blob",
    })
    return {
      blob: res.data as Blob,
      filename:
        filenameFromDisposition(res.headers?.["content-disposition"]) ??
        `enquiries-${dayValue(new Date())}.xlsx`,
    }
  } catch (err) {
    throw await withBlobErrorBody(err)
  }
}

// ── The person's email switch ─────────────────────────────────

export const getEnquiryAlertsApi = async (orgId: string): Promise<EnquiryAlerts> => {
  const res = await api.get("/enquiries/alerts", { ...asPerson, params: { org_id: orgId } })
  return res.data.data
}

export const updateEnquiryAlertsApi = async (
  orgId: string,
  email: boolean
): Promise<EnquiryAlerts> => {
  const res = await api.patch("/enquiries/alerts", { org_id: orgId, email }, asPerson)
  return res.data.data
}
