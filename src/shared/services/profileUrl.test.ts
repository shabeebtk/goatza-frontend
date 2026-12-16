import { readFileSync } from "node:fs"
import { afterEach, describe, expect, it, vi } from "vitest"

import { pageShareUrl, publicPagePath } from "@/features/orgPage/format"
import { profilePath, profileUrl } from "./profileUrl"

/**
 * One public URL per profile: what every Share and Copy gives out is the
 * address the page itself names as canonical. The short goatza.com/<handle>
 * redirects to it.
 */

afterEach(() => vi.unstubAllEnvs())

describe("the one public link", () => {
  it("is the route the page lives at, for a person and for a club", () => {
    expect(profilePath("riya", "user")).toBe("/profile/riya")
    expect(profilePath("kannurfc", "organization")).toBe("/organization/profile/kannurfc")
  })

  it("is absolute on the configured site", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://goatza.com/")
    expect(profileUrl("kannurfc", "organization")).toBe("https://goatza.com/organization/profile/kannurfc")
  })

  it("is what the club's page hub copies, shares and puts in its QR", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://goatza.com")
    expect(pageShareUrl("kannurfc")).toBe(profileUrl("kannurfc", "organization"))
    expect(publicPagePath("kannurfc")).toBe(profilePath("kannurfc", "organization"))
  })

  it("is where the short link redirects for good", () => {
    const vanity = readFileSync("src/app/[username]/page.tsx", "utf8")
    expect(vanity).toContain("permanentRedirect(")
    expect(vanity).toContain("profilePath(")
  })
})
