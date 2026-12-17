/**
 * Where a request to the API goes when it is made ON THE SERVER (route
 * handlers, server components, generateMetadata). The browser's half is
 * `apiBase.ts`.
 *
 * SERVER ONLY by intent. It carries no `import "server-only"` because the
 * package is not installed and publicProfile.api.ts, which is also bundled for
 * the browser, calls it behind its own `typeof window` check. Calling it in the
 * browser is harmless but pointless: there a path-shaped NEXT_PUBLIC_API_URL is
 * already the right answer.
 *
 * Why the server needs its own answer: in production NEXT_PUBLIC_API_URL is
 * "/api" (the Vercel rewrite), and a relative URL is not a URL on the server.
 * `fetch("/api/…")` throws "Failed to parse URL". That is what turned every
 * profile page into a 404 once, and later the session share card and the
 * trial pass into "Couldn't make the image".
 *
 * Resolution order:
 *   1. API_ORIGIN — an explicit, server-only origin pointing STRAIGHT at
 *      Django (https://goatza-backend.onrender.com in production). Preferred:
 *      going through the site origin means the serverless function calls back
 *      into Vercel's edge and out again, two extra hops and a rewrite that can
 *      be reconfigured out from under us.
 *   2. An already-absolute NEXT_PUBLIC_API_URL (local dev points at Django).
 *   3. The path-shaped value joined onto the site origin — the Vercel rewrite
 *      path, now with an origin in front of it.
 *   Nothing usable → "" (the caller logs why and fails).
 *
 * Never emit a trailing slash: `/api` is a rewrite, and `/api/public/…/`
 * round-trips through a Vercel 308 into Django's APPEND_SLASH 301, which drops
 * the `/api` prefix and 404s — in production only.
 */

import { siteOrigin } from "./siteOrigin"

export type ServerApiEnv = {
  /** API_ORIGIN: server-only, straight at Django. */
  apiOrigin?: string
  /** NEXT_PUBLIC_API_URL: "/api" in production, absolute in local dev. */
  publicApiUrl?: string
}

const stripSlash = (value: string) => value.trim().replace(/\/+$/, "")

const isAbsolute = (value: string) => /^https?:\/\//i.test(value)

/** The path vercel.json rewrites to Django. */
export const DEFAULT_API_PATH = "/api"

/**
 * The pure rule, with everything it reads passed in, so it is testable without
 * touching process.env. `origin` is the site origin (`siteOrigin()`).
 */
export function resolveServerApiBase(env: ServerApiEnv, origin: string): string {
  const explicit = stripSlash(env.apiOrigin ?? "")
  if (explicit) return explicit

  const configured = stripSlash(env.publicApiUrl ?? "")
  if (isAbsolute(configured)) return configured

  const site = stripSlash(origin)
  if (!site) return ""

  // An unset NEXT_PUBLIC_API_URL means the rewrite's own path: vercel.json
  // sends `/api/*` to Django, and the bare site origin is the Next app, not
  // the API.
  const path = configured || DEFAULT_API_PATH
  return `${site}${path.startsWith("/") ? path : `/${path}`}`
}

/** The server's API base from this deployment's env. "" when nothing is set. */
export function serverApiBase(): string {
  return resolveServerApiBase(
    {
      apiOrigin: process.env.API_ORIGIN,
      publicApiUrl: process.env.NEXT_PUBLIC_API_URL,
    },
    siteOrigin()
  )
}
