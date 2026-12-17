/**
 * Canonical absolute origin of the site — for og:url, canonical links, the
 * sitemap, the share card and the server's API base (serverApiBase.ts).
 *
 * Lives in shared rather than in publicProfile.api.ts (which re-exports it, so
 * every existing import keeps working) because `serverApiBase` needs it and
 * publicProfile.api.ts needs `serverApiBase`: keeping it there would make the
 * two modules import each other.
 *
 * NEXT_PUBLIC_SITE_URL is the intended source, but it is a value somebody has
 * to remember to set in the Vercel dashboard, and when it is missing every
 * absolute URL this app emits silently becomes a relative one that no scraper
 * follows. So Vercel's own injected vars are the fallback:
 * VERCEL_PROJECT_PRODUCTION_URL first (the stable production domain — a
 * canonical URL must NOT be a per-deployment hostname), then VERCEL_URL.
 */

const stripSlash = (value: string) => value.replace(/\/+$/, "")

export function siteOrigin(): string {
  const configured = stripSlash(process.env.NEXT_PUBLIC_SITE_URL ?? "")
  if (configured) return configured

  const vercel =
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.NEXT_PUBLIC_VERCEL_URL ||
    process.env.VERCEL_URL

  if (vercel) return `https://${stripSlash(vercel)}`

  // Last resort in the browser. Never available on the server, which is why
  // the vars above matter.
  if (typeof window !== "undefined") return window.location.origin

  return ""
}
