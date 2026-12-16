/**
 * What a person reads when the server says no, and the 429 in particular:
 * DRF's "Request was throttled. Expected available in 42 seconds." used to be
 * shown as it was. A 429 is always the server's own `message` (the app's
 * envelope) or our sentence, through every extractor that reads one.
 */

import { AxiosError, type AxiosResponse } from "axios"
import { describe, expect, it } from "vitest"

import { getApiErrorMessage as uploadErrorMessage } from "@/shared/services/apiError"
import { getApiErrorMessage } from "./getApiErrorMessage"
import {
  RATE_LIMIT_MESSAGE,
  RETRY_AFTER_DEFAULT_MS,
  RETRY_AFTER_MAX_MS,
  isRateLimited,
  rateLimitMessage,
  retryAfterMs,
} from "./rateLimit"

const httpError = (status: number, data: unknown, headers: Record<string, string> = {}) =>
  new AxiosError(`Request failed with status code ${status}`, "ERR", undefined, undefined, {
    status,
    data,
    headers,
  } as unknown as AxiosResponse)

const DRF_THROTTLED = { detail: "Request was throttled. Expected available in 42 seconds." }
const ENVELOPE = {
  success: false,
  message: "Too many tries. Please wait 15 minutes and try again.",
  data: { code: "rate_limited", retry_after: 900 },
}

describe("a 429", () => {
  it.each([
    ["the app's", getApiErrorMessage],
    ["the composers'", (err: unknown) => uploadErrorMessage(err, "Couldn't post that.")],
  ])("through %s extractor: the envelope's sentence, or ours, never DRF's", (_name, messageOf) => {
    expect(messageOf(httpError(429, ENVELOPE))).toBe(ENVELOPE.message)
    expect(messageOf(httpError(429, DRF_THROTTLED))).toBe(RATE_LIMIT_MESSAGE)
    // A proxy's own 429: an HTML page, or nothing.
    expect(messageOf(httpError(429, "<html>Too Many Requests</html>"))).toBe(RATE_LIMIT_MESSAGE)
    expect(messageOf(httpError(429, undefined))).toBe(RATE_LIMIT_MESSAGE)
  })

  it("says the agreed sentence", () => {
    expect(RATE_LIMIT_MESSAGE).toBe("Too many tries. Please wait a minute and try again.")
  })
})

describe("everything else is unchanged", () => {
  it("message, then error, then detail, then a field, then the fallback", () => {
    expect(getApiErrorMessage(httpError(400, { message: "No." }))).toBe("No.")
    expect(getApiErrorMessage(httpError(400, { error: "Nope." }))).toBe("Nope.")
    expect(getApiErrorMessage(httpError(403, { detail: "Accept the terms." }))).toBe("Accept the terms.")
    expect(getApiErrorMessage(httpError(400, { data: { errors: { name: "Too short." } } }))).toBe("Too short.")
    expect(getApiErrorMessage(httpError(500, undefined), "Try later.")).toBe("Try later.")
  })

  it("no answer at all is a connection problem", () => {
    expect(getApiErrorMessage(new AxiosError("Network Error"))).toBe("Check your internet connection and try again")
  })
})

describe("rateLimit", () => {
  it("is only a 429", () => {
    expect(isRateLimited(httpError(429, ENVELOPE))).toBe(true)
    expect(isRateLimited(httpError(503, ENVELOPE))).toBe(false)
    expect(rateLimitMessage(httpError(400, ENVELOPE))).toBeNull()
    for (const thrown of [null, undefined, "429", new Error("x")]) {
      expect(isRateLimited(thrown)).toBe(false)
    }
  })

  it("waits as long as the header says, then the body, then the default", () => {
    expect(retryAfterMs(httpError(429, { data: { retry_after: 9 } }, { "retry-after": "12" }))).toBe(12_000)
    expect(retryAfterMs(httpError(429, { data: { retry_after: 9 } }))).toBe(9_000)
    expect(retryAfterMs(httpError(429, DRF_THROTTLED))).toBe(RETRY_AFTER_DEFAULT_MS)
    // The header's other form is a date: not worth a parser, so the default.
    expect(retryAfterMs(httpError(429, undefined, { "retry-after": "Wed, 21 Oct 2026 07:28:00 GMT" }))).toBe(
      RETRY_AFTER_DEFAULT_MS
    )
  })

  it("never waits more than a minute at once, and never not at all", () => {
    expect(retryAfterMs(httpError(429, ENVELOPE))).toBe(RETRY_AFTER_MAX_MS)
    expect(retryAfterMs(httpError(429, undefined, { "retry-after": "0" }))).toBeGreaterThanOrEqual(1_000)
  })
})
