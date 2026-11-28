/**
 * /pricing: found by a search engine only once there are plans on it, and ?for=
 * decided on the server.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

const fetchPublicPlans = vi.hoisted(() => vi.fn())
vi.mock("@/features/plans/services/publicPlans.api", () => ({ fetchPublicPlans }))
vi.mock("@/features/profile/services/publicProfile.api", () => ({
  siteOrigin: () => "https://goatza.com",
}))
vi.mock("@/features/plans/components/PricingPage/PricingPage", () => ({ default: () => null }))

import { publicPlans } from "@/features/plans/testing"

const { default: PricingRoute, generateMetadata } = await import("./page")

type Props = { plans: unknown; initialAudience: unknown }

async function props(search: Record<string, string | string[] | undefined> = {}): Promise<Props> {
  const element = await PricingRoute({ searchParams: Promise.resolve(search) })
  return element.props as Props
}

beforeEach(() => {
  fetchPublicPlans.mockReset().mockResolvedValue(publicPlans())
})

describe("metadata", () => {
  it("is canonical and indexable with plans on it", async () => {
    const metadata = await generateMetadata()
    expect(metadata.title).toBe("Goatza Pro — pricing")
    expect(metadata.alternates?.canonical).toBe("https://goatza.com/pricing")
    expect(metadata.robots).toBeUndefined()
  })

  it.each([
    ["the plans are hidden", publicPlans({ pricing_visible: false })],
    ["there was no answer", null],
  ])("is noindex while %s", async (_name, plans) => {
    fetchPublicPlans.mockResolvedValue(plans)
    expect((await generateMetadata()).robots).toEqual({ index: false })
  })
})

describe("the page", () => {
  it("hands over the plans and the audience the link names", async () => {
    expect((await props()).initialAudience).toBeNull()
    expect((await props({ for: "club" })).initialAudience).toBe("organization")
    expect((await props({ for: "player" })).initialAudience).toBe("person")
    expect((await props({ for: ["club", "player"] })).initialAudience).toBe("organization")
    expect((await props({ for: "everyone" })).initialAudience).toBeNull()
    expect((await props()).plans).toEqual(publicPlans())
  })
})
