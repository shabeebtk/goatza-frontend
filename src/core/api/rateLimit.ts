/**
 * Reading a 429, in one place.
 *
 * Every 429 from the backend carries the app's envelope
 * (`{success: false, message, data: {code: "rate_limited", retry_after}}`) and
 * a `Retry-After` header. DRF's own body is `{detail: "Request was throttled.
 * Expected available in 42 seconds."}`, and that is not a sentence for a
 * person: anything without a `message` gets ours instead.
 *
 * Reads the error's shape rather than `isAxiosError`, because the auth screens'
 * extractors do too.
 */

export const RATE_LIMIT_MESSAGE = "Too many tries. Please wait a minute and try again."

/** The wait when the server did not say, and the most we will ever wait at once. */
export const RETRY_AFTER_DEFAULT_MS = 20_000
export const RETRY_AFTER_MAX_MS = 60_000
/** "Retry-After: 0" must not become a loop with no pause in it. */
const RETRY_AFTER_MIN_MS = 1_000

type RateLimitedResponse = {
  status?: number
  headers?: Record<string, unknown>
  data?: { message?: unknown; data?: { retry_after?: unknown } | null } | null
}

const responseOf = (err: unknown): RateLimitedResponse | undefined =>
  (err as { response?: RateLimitedResponse } | null | undefined)?.response

export function isRateLimited(err: unknown): boolean {
  return responseOf(err)?.status === 429
}

/** What to say about a 429, or null when `err` is not one. */
export function rateLimitMessage(err: unknown): string | null {
  if (!isRateLimited(err)) return null
  const message = responseOf(err)?.data?.message
  return typeof message === "string" && message.trim() ? message : RATE_LIMIT_MESSAGE
}

/** Seconds as a positive number, or null. A header's HTTP-date form is null too. */
function seconds(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

/**
 * How long to wait before asking again: the header, then the body's
 * `retry_after` (a cross-origin response hides the header), then the default.
 */
export function retryAfterMs(err: unknown): number {
  const response = responseOf(err)
  const said = seconds(response?.headers?.["retry-after"]) ?? seconds(response?.data?.data?.retry_after)
  if (said === null) return RETRY_AFTER_DEFAULT_MS
  return Math.min(Math.max(said * 1000, RETRY_AFTER_MIN_MS), RETRY_AFTER_MAX_MS)
}
