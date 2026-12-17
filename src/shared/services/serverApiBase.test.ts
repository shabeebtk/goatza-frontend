/**
 * serverApiBase — where a request made ON THE SERVER goes.
 *
 * The rule is pure (resolveServerApiBase takes everything it reads), so most
 * of this is about the resolution order and the one shape it must never emit:
 * a trailing slash, which in production turns `/api/public/…/` into a 308
 * then a 301 that drops `/api`, and a 404. The last block reads the real env
 * through serverApiBase(), so the wiring to process.env is pinned too.
 */

import { afterEach, describe, expect, it, vi } from "vitest"

import { DEFAULT_API_PATH, resolveServerApiBase, serverApiBase } from "./serverApiBase"

const SITE = "https://goatza.com"
const DJANGO = "https://goatza-backend.onrender.com"

describe("resolveServerApiBase", () => {
  it("joins the path-shaped public URL onto the site origin", () => {
    // Production: NEXT_PUBLIC_API_URL is the Vercel rewrite, which is not a
    // URL on the server until it has an origin in front of it.
    expect(resolveServerApiBase({ publicApiUrl: "/api" }, SITE)).toBe(`${SITE}/api`)
  })

  it("prefers API_ORIGIN over everything", () => {
    expect(
      resolveServerApiBase({ apiOrigin: DJANGO, publicApiUrl: "http://localhost:8000/api" }, SITE)
    ).toBe(DJANGO)
    expect(resolveServerApiBase({ apiOrigin: DJANGO, publicApiUrl: "/api" }, SITE)).toBe(DJANGO)
    // Even with no site origin to fall back on.
    expect(resolveServerApiBase({ apiOrigin: DJANGO }, "")).toBe(DJANGO)
  })

  it("uses an absolute NEXT_PUBLIC_API_URL when there is no API_ORIGIN", () => {
    expect(resolveServerApiBase({ publicApiUrl: "http://localhost:8000/api" }, SITE)).toBe(
      "http://localhost:8000/api"
    )
    // The scheme check is not case-sensitive.
    expect(resolveServerApiBase({ publicApiUrl: "HTTPS://api.example.com" }, "")).toBe(
      "HTTPS://api.example.com"
    )
  })

  it("treats a blank API_ORIGIN as unset", () => {
    expect(resolveServerApiBase({ apiOrigin: "   ", publicApiUrl: "/api" }, SITE)).toBe(`${SITE}/api`)
  })

  it("falls back to the rewrite's own path when NEXT_PUBLIC_API_URL is unset", () => {
    // The bare site origin is the Next app, not the API.
    expect(DEFAULT_API_PATH).toBe("/api")
    expect(resolveServerApiBase({}, SITE)).toBe(`${SITE}/api`)
    expect(resolveServerApiBase({ publicApiUrl: "" }, SITE)).toBe(`${SITE}/api`)
  })

  it("puts a slash between the origin and a path written without one", () => {
    expect(resolveServerApiBase({ publicApiUrl: "api" }, SITE)).toBe(`${SITE}/api`)
  })

  it("never ends in a slash, whatever it was given", () => {
    const results = [
      resolveServerApiBase({ apiOrigin: `${DJANGO}/` }, SITE),
      resolveServerApiBase({ apiOrigin: `${DJANGO}//` }, SITE),
      resolveServerApiBase({ publicApiUrl: "http://localhost:8000/api/" }, SITE),
      resolveServerApiBase({ publicApiUrl: "/api/" }, SITE),
      resolveServerApiBase({ publicApiUrl: "/api" }, `${SITE}/`),
      resolveServerApiBase({}, `${SITE}/`),
    ]

    expect(results).toEqual([DJANGO, DJANGO, "http://localhost:8000/api", `${SITE}/api`, `${SITE}/api`, `${SITE}/api`])
    for (const base of results) expect(base.endsWith("/")).toBe(false)
  })

  it("trims whitespace a dashboard paste left on a value", () => {
    expect(resolveServerApiBase({ apiOrigin: ` ${DJANGO}/ ` }, SITE)).toBe(DJANGO)
    expect(resolveServerApiBase({ publicApiUrl: " /api " }, SITE)).toBe(`${SITE}/api`)
  })

  it("gives back an empty string when nothing usable is set", () => {
    // A path with no origin to put it on is not a URL; the caller logs why.
    expect(resolveServerApiBase({ publicApiUrl: "/api" }, "")).toBe("")
    expect(resolveServerApiBase({}, "")).toBe("")
  })
})

describe("serverApiBase", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  /** Every var siteOrigin and serverApiBase read, cleared, then the given ones set. */
  function env(values: Record<string, string>) {
    for (const name of [
      "API_ORIGIN",
      "NEXT_PUBLIC_API_URL",
      "NEXT_PUBLIC_SITE_URL",
      "NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL",
      "VERCEL_PROJECT_PRODUCTION_URL",
      "NEXT_PUBLIC_VERCEL_URL",
      "VERCEL_URL",
    ]) {
      vi.stubEnv(name, values[name] ?? "")
    }
  }

  it("reads API_ORIGIN first", () => {
    env({ API_ORIGIN: `${DJANGO}/`, NEXT_PUBLIC_API_URL: "/api", NEXT_PUBLIC_SITE_URL: SITE })
    expect(serverApiBase()).toBe(DJANGO)
  })

  it("joins NEXT_PUBLIC_API_URL onto the site origin", () => {
    env({ NEXT_PUBLIC_API_URL: "/api", NEXT_PUBLIC_SITE_URL: `${SITE}/` })
    expect(serverApiBase()).toBe(`${SITE}/api`)
  })

  it("takes the site origin from Vercel's own vars when NEXT_PUBLIC_SITE_URL is missing", () => {
    env({ NEXT_PUBLIC_API_URL: "/api", VERCEL_PROJECT_PRODUCTION_URL: "goatza.com" })
    expect(serverApiBase()).toBe("https://goatza.com/api")
  })

  it("is empty on a server with nothing configured", () => {
    env({ NEXT_PUBLIC_API_URL: "/api" })
    expect(serverApiBase()).toBe("")
  })
})
