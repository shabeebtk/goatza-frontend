/**
 * `sitemap.ts` — the file robots.ts already points crawlers at.
 *
 * The two tests that matter are the degradation ones. A sitemap route runs at
 * build/revalidate time with no user watching it, so the failure mode is not "a
 * wrong URL" but "the whole route threw and the site has no sitemap at all" —
 * and nothing would tell us. Both an unset site origin and an unreachable API
 * must still produce a usable file.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const ENV_KEYS = [
  "NEXT_PUBLIC_API_URL",
  "NEXT_PUBLIC_SITE_URL",
  "API_ORIGIN",
  "VERCEL_URL",
  "VERCEL_PROJECT_PRODUCTION_URL",
  "NEXT_PUBLIC_VERCEL_URL",
  "NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL",
] as const

const SITE = "https://goatza.com"

let saved: Record<string, string | undefined>

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  for (const key of ENV_KEYS) delete process.env[key]
  vi.stubGlobal("fetch", vi.fn())
  // The server branch of the API base resolution is the one under test.
  vi.stubGlobal("window", undefined)
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function load() {
  vi.resetModules()
  return (await import("./sitemap")).default
}

function feedResponse(data: unknown) {
  return { ok: true, status: 200, json: async () => ({ success: true, data }) }
}

const FEED = {
  users: [{ username: "striker", updated_at: "2026-09-01T10:00:00+00:00" }],
  organizations: [
    { username: "dreamfc", updated_at: "2026-08-20T08:30:00+00:00" },
  ],
}

/**
 * Every static entry, in order: home, the four legal documents, /install, then
 * the pages a payment provider checks (the two payment policies, About, Contact).
 */
const STATIC_PATHS = [
  "/",
  "/terms",
  "/privacy",
  "/guidelines",
  "/safety",
  "/install",
  "/refund-policy",
  "/shipping-policy",
  "/about",
  "/contact",
]

const absolute = (path: string) => (path === "/" ? `${SITE}/` : `${SITE}${path}`)

function urls(entries: Array<{ url: string }>) {
  return entries.map((entry) => entry.url)
}

describe("static entries", () => {
  it("always lists home, the legal pages, /install and the payment pages, absolute", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      feedResponse({ users: [], organizations: [] })
    )

    const entries = await (await load())()

    expect(urls(entries)).toEqual(STATIC_PATHS.map(absolute))
  })

  it("strips a trailing slash off the configured site URL", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://goatza.com/"
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      feedResponse({ users: [], organizations: [] })
    )

    const entries = await (await load())()

    // Not "https://goatza.com//" — robots.ts strips the same way.
    expect(entries[0].url).toBe(`${SITE}/`)
  })

  it("gives home the highest priority and legal pages the lowest", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      feedResponse({ users: [], organizations: [] })
    )

    const entries = await (await load())()

    expect(entries[0].priority).toBe(1)
    expect(entries[1].priority).toBe(0.3)
    expect(entries[1].changeFrequency).toBe("monthly")
  })

  it("lists /install monthly, just under the profiles", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      feedResponse({ users: [], organizations: [] })
    )

    const entries = await (await load())()
    const install = entries.find((entry) => entry.url === `${SITE}/install`)

    expect(install?.priority).toBe(0.6)
    expect(install?.changeFrequency).toBe("monthly")
  })

  it.each(["/refund-policy", "/shipping-policy", "/about", "/contact"])(
    "lists %s yearly, at the floor priority",
    async (path) => {
      process.env.NEXT_PUBLIC_SITE_URL = SITE
      process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
      ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
        feedResponse({ users: [], organizations: [] })
      )

      const entries = await (await load())()
      const entry = entries.find((candidate) => candidate.url === absolute(path))

      expect(entry).toMatchObject({ changeFrequency: "yearly", priority: 0.3 })
    }
  )
})

describe("profile entries", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(feedResponse(FEED))
  })

  it("maps users and orgs onto their public route shapes", async () => {
    const entries = await (await load())()

    expect(urls(entries)).toContain(`${SITE}/profile/striker`)
    expect(urls(entries)).toContain(
      `${SITE}/organization/profile/dreamfc`
    )
  })

  it("carries lastModified from updated_at", async () => {
    const entries = await (await load())()
    const profile = entries.find(
      (entry) => entry.url === `${SITE}/profile/striker`
    )

    expect(profile?.lastModified).toEqual(new Date(FEED.users[0].updated_at))
    expect(profile?.changeFrequency).toBe("weekly")
  })

  it("drops an unparseable timestamp rather than emitting Invalid Date", async () => {
    // "Invalid Date" serializes into the XML as that literal string and makes
    // the whole <url> entry unusable to a crawler. No hint beats a broken one.
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      feedResponse({
        users: [{ username: "striker", updated_at: "not-a-date" }],
        organizations: [],
      })
    )

    const entries = await (await load())()
    const profile = entries.find(
      (entry) => entry.url === `${SITE}/profile/striker`
    )

    expect(profile).toBeDefined()
    expect(profile?.lastModified).toBeUndefined()
  })

  it("never lists recruitment detail pages", async () => {
    // They are in the authenticated route group and robots.ts disallows
    // /recruitments — the org profile is the indexable unit instead.
    const entries = await (await load())()

    expect(urls(entries).some((url) => url.includes("/recruitments"))).toBe(
      false
    )
  })

  it("fetches the feed on an hourly revalidate window", async () => {
    await (await load())()

    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(init.next).toEqual({ revalidate: 3600 })
  })
})

describe("degradation", () => {
  it("returns the static entries when the API is unreachable", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
    ;(fetch as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("ECONNREFUSED")
    )

    const entries = await (await load())()

    expect(urls(entries)).toEqual(STATIC_PATHS.map(absolute))
  })

  it("returns the static entries when the API answers a 5xx", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({}),
    })

    const entries = await (await load())()

    expect(entries).toHaveLength(STATIC_PATHS.length)
  })

  it("falls back to relative static paths with no site origin", async () => {
    // Nothing set: no NEXT_PUBLIC_SITE_URL and none of Vercel's injected vars.
    const entries = await (await load())()

    expect(urls(entries)).toEqual(STATIC_PATHS)
    // And it does not try to build profile URLs it cannot make absolute.
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe("the pricing page", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
  })

  /** The handles feed and the plans, each from its own endpoint. */
  function answer(plans: unknown) {
    ;(fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) =>
      url.endsWith("/public/billing/plans")
        ? plans === null
          ? { ok: false, status: 503, json: async () => ({}) }
          : feedResponse(plans)
        : feedResponse(FEED)
    )
  }

  it("is listed once it has plans on it", async () => {
    answer({ pricing_visible: true, subscriptions_open: false, plans: { person: [], organization: [] } })

    const entries = await (await load())()
    const pricing = entries.find((entry) => entry.url === `${SITE}/pricing`)

    expect(pricing).toMatchObject({ changeFrequency: "monthly", priority: 0.6 })
    expect(urls(entries)).toContain(`${SITE}/profile/striker`)
  })

  it.each([
    ["they are hidden", { pricing_visible: false, subscriptions_open: false, plans: {} }],
    ["the plans could not be read", null],
  ])("is left out while %s, and costs nothing else", async (_name, plans) => {
    answer(plans)

    const entries = await (await load())()

    expect(urls(entries)).not.toContain(`${SITE}/pricing`)
    expect(urls(entries)).toContain(`${SITE}/profile/striker`)
  })

  it("survives the handles feed being down", async () => {
    ;(fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) =>
      url.endsWith("/public/billing/plans")
        ? feedResponse({ pricing_visible: true, subscriptions_open: false, plans: {} })
        : { ok: false, status: 503, json: async () => ({}) }
    )

    const entries = await (await load())()

    expect(urls(entries)).toContain(`${SITE}/pricing`)
    expect(entries).toHaveLength(STATIC_PATHS.length + 1)
  })
})

describe("squad entries", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000"
  })

  it("adds every squad the feed lists, under its club's profile", async () => {
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      feedResponse({
        ...FEED,
        squads: [
          {
            org_username: "dreamfc",
            squad_id: "sq-1",
            updated_at: "2026-11-10T09:00:00+00:00",
          },
        ],
      })
    )

    const entries = await (await load())()
    const squad = entries.find((entry) =>
      entry.url.endsWith("/organization/profile/dreamfc/squads/sq-1")
    )

    expect(squad?.url).toBe(`${SITE}/organization/profile/dreamfc/squads/sq-1`)
    expect(squad?.lastModified).toEqual(new Date("2026-11-10T09:00:00+00:00"))
  })

  it("still lists users and orgs from a feed with no squads key", async () => {
    ;(fetch as ReturnType<typeof vi.fn>).mockResolvedValue(feedResponse(FEED))

    const listed = urls(await (await load())())

    expect(listed).toContain(`${SITE}/profile/striker`)
    expect(listed).toContain(`${SITE}/organization/profile/dreamfc`)
    expect(listed.some((url) => url.includes("/squads/"))).toBe(false)
  })
})
