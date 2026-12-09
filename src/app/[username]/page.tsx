/**
 * GET /<username> — the vanity URL, resolved to the real profile page.
 *
 * The share card's footer prints `goatza.com/<username>` and the QR beside it
 * points at `/profile/<username>`. Until this route existed the printed line
 * was a lie: somebody reading it off an image we asked them to trust, typing it
 * in, and landing on a 404. This is that URL made real.
 *
 * ── Why a page and not a route handler ───────────────────────
 *
 * This was a `route.ts` returning `new Response("Not found")`, and that plain
 * black line of text was what every mistyped URL in the app rendered — because
 * a single dynamic segment here catches EVERY unknown top-level path, and a
 * route handler returns bytes, not UI. It can never reach `app/not-found.tsx`.
 * A page can: `notFound()` renders the nearest not-found boundary, which is the
 * designed 404. The username lookup below is unchanged — the handler's job was
 * always "does this account exist", and it still is. Only the shape of the
 * answer changed.
 *
 * ── Route precedence ─────────────────────────────────────────
 *
 * A static segment always beats a dynamic one in the App Router, so every page
 * that exists today — /home, /profile/x, /auth, /card/… — resolves exactly as
 * it did and never reaches this page. Route groups do not appear in the URL,
 * so `(autheticated)/home` is `/home` for this purpose.
 *
 * The risk runs the other way, and it is a real one: a NEW top-level route
 * added later silently shadows any user who already owns that username, and
 * their vanity link starts resolving to a page that is not theirs. RESERVED
 * below is the register of names that are ours. Adding a top-level route means
 * adding its segment there.
 *
 * ── Why 308 ──────────────────────────────────────────────────
 *
 * `permanentRedirect` (308), not `redirect` (307): permanent, and method- and
 * body-preserving. The canonical URL of a profile is `/profile/<username>` —
 * that is what the page's `alternates.canonical` says and what the sitemap
 * lists — so this must not look to a crawler like a second address for the same
 * content.
 */

import { notFound, permanentRedirect } from "next/navigation"
import {
  getPublicOrganizationProfile,
  getPublicUserProfile,
} from "@/features/profile/services/publicProfile.api"
import { profilePath } from "@/shared/services/profileUrl"

/**
 * Names that are the platform's, not a person's.
 *
 * Every top-level segment under `src/app` (route groups excluded, their
 * children included), plus the paths Next and Vercel serve from outside the
 * router: `/api` is rewritten wholesale to Django by vercel.json, `_next` is
 * the build output, and everything in `public/` is served at the root.
 *
 * Checked BEFORE the backend call, so a crawler walking `/robots.txt`,
 * `/sitemap.xml` and a hundred other guesses costs us nothing. Most of these
 * are already claimed by a static route or a static file and would never arrive
 * here — the list is the belt to that pair of braces, and it is what stops a
 * username from ever being taken for one of them.
 */
const RESERVED = new Set([
  // Proxied to Django, never Next's to serve.
  "api",
  // Build output and framework-owned paths.
  "_next",
  "_vercel",
  // Top-level app segments.
  // The About and Contact pages. The backend and shared/constants/username
  // reserve them too. (/refund-policy and /shipping-policy need no entry: a
  // username is [a-z0-9_], so it can never contain their hyphen.)
  "about",
  // Staff pages: /admin/inbox (the admin connector's media inbox). Already
  // reserved in shared/constants/username and on the backend.
  "admin",
  "auth",
  // A player's badges: /badges. The backend reserves it too.
  "badges",
  "card",
  // Goatza's goals with dates: /challenges. The backend reserves it too.
  "challenges",
  "chat",
  "coaching",
  "contact",
  "cv",
  "explore",
  // The parent consent page, /guardian/<token>.
  "guardian",
  "highlights",
  "home",
  // The "add Goatza to your home screen" page. The backend reserves it too.
  "install",
  "messages",
  "notifications",
  "org-invite",
  "organization",
  "posts",
  // The plans page. The backend reserves it too.
  "pricing",
  "profile",
  // The shareable recruitment link, /r/<id>. See shared/services/recruitmentUrl.
  "r",
  "recruitments",
  "scouting",
  "search",
  "settings",
  // A squad's invite link, /squad-invite/<token>.
  "squad-invite",
  // A player's training: /training and its pages. The backend reserves it too.
  "training",
  // Generated at the root.
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  // Served from public/.
  "fonts",
  "icons",
  "landing",
  "manifest.json",
  "firebase-messaging-sw.js",
  "file.svg",
  "globe.svg",
  "goatza-logo.svg",
  "next.svg",
  "vercel.svg",
  "window.svg",
])

type SearchParams = Record<string, string | string[] | undefined>

/** Rebuilds `?a=1&b=2` so a query string on the vanity link survives the hop. */
function queryString(params: SearchParams): string {
  const search = new URLSearchParams()

  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((entry) => search.append(key, entry))
    else if (value !== undefined) search.append(key, value)
  }

  const encoded = search.toString()
  return encoded ? `?${encoded}` : ""
}

export default async function VanityProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>
  searchParams: Promise<SearchParams>
}) {
  const { username } = await params

  if (RESERVED.has(username.toLowerCase())) notFound()

  // Does this account exist? Users first: they are the ones the card prints a
  // vanity URL for, so the common case is one round trip. `/public/profile/`
  // 404s for an organization rather than returning its bundle, so an org costs
  // the second call — and `type` on whichever bundle comes back is what picks
  // the destination.
  const bundle =
    (await getPublicUserProfile(username)) ??
    (await getPublicOrganizationProfile(username))

  // Not found, and deliberately indistinguishable from a typo — the same rule
  // the card renderer follows, for the same reason. A hidden profile and a
  // username nobody has ever registered must look identical from out here, or
  // this route becomes a way to enumerate which accounts exist behind the
  // public toggle. Both land on the same 404 page.
  if (!bundle?.profile?.username) notFound()

  permanentRedirect(
    `${profilePath(bundle.profile.username, bundle.type)}` +
      queryString(await searchParams)
  )
}
