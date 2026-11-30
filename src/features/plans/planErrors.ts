import { isAxiosError } from "axios"

import type { PlanErrorCode, PlanErrorPayload } from "./types"

/**
 * A plan refusal: 403 with the code INSIDE the envelope, at
 * `response.data.data.code` (apps/billing/errors.py). Not to be confused with the
 * terms and guardian gates, whose code is at `response.data.code`.
 */
export const PLAN_ERROR_CODES = ["plan_limit", "plan_required"] as const

type PlanErrorBody = {
  message?: unknown
  data?: Partial<PlanErrorPayload> & { errors?: { non_field_errors?: unknown } }
}

const FALLBACK_SENTENCE = "This isn't included in your plan."

function isPlanCode(code: unknown): code is PlanErrorCode {
  return (PLAN_ERROR_CODES as readonly unknown[]).includes(code)
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" ? value : null
}

function sentenceOf(body: PlanErrorBody): string {
  if (typeof body.message === "string" && body.message) return body.message
  const error = body.data?.errors?.non_field_errors
  return typeof error === "string" && error ? error : FALLBACK_SENTENCE
}

/** The payload out of a response body, or null when it isn't a plan refusal. */
function payloadFromBody(raw: unknown): PlanErrorPayload | null {
  if (typeof raw !== "object" || raw === null) return null

  const body = raw as PlanErrorBody
  const data = body.data
  if (!data || !isPlanCode(data.code)) return null

  return {
    code: data.code,
    message: sentenceOf(body),
    feature: data.feature ?? "",
    feature_name: data.feature_name ?? "This",
    audience: data.audience === "organization" ? "organization" : "person",
    limit: numberOrNull(data.limit),
    used: numberOrNull(data.used),
    plan: { key: data.plan?.key ?? "", name: data.plan?.name ?? "Free" },
    upgrade: data.upgrade ?? null,
    pricing_visible: data.pricing_visible === true,
    subscriptions_open: data.subscriptions_open === true,
  }
}

/** What the server refused and what would help, or null for any other error. */
export function planErrorPayload(err: unknown): PlanErrorPayload | null {
  if (!isAxiosError(err) || err.response?.status !== 403) return null
  return payloadFromBody(err.response.data)
}

export function isPlanError(err: unknown): boolean {
  return planErrorPayload(err) !== null
}

/**
 * The same, for a download: a request made with `responseType: "blob"` gets its
 * REFUSAL as a Blob too (the applicants .xlsx). The error itself is left as it
 * was, for the caller to read in its own way.
 */
export async function planErrorPayloadFromBlob(err: unknown): Promise<PlanErrorPayload | null> {
  if (!isAxiosError(err) || err.response?.status !== 403) return null

  const body: unknown = err.response.data
  if (!(body instanceof Blob)) return null

  try {
    return payloadFromBody(JSON.parse(await body.text()))
  } catch {
    // Not JSON (a proxy's HTML page): not ours.
    return null
  }
}
