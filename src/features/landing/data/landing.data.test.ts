import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import { productPreview } from "./landing.data"

/**
 * Goatza launches in Kerala, and the landing page's demo content should look
 * like the people it is for. The old placeholders (a Manchester club, English
 * names) are pinned out so they don't drift back in.
 */
describe("the landing page's demo content", () => {
  const all = JSON.stringify(productPreview)

  it("is a Kerala player and club", () => {
    expect(all).toContain("Arjun Nair")
    expect(all).toContain("Malabar United FC")
    expect(all).toContain("Kozhikode, Kerala")
  })

  it("has none of the old Western placeholders", () => {
    for (const old of ["Jordan Marsh", "Riverside FC", "Manchester"]) {
      expect(all).not.toContain(old)
    }
  })
})

describe("the landing page", () => {
  it("no longer has the counting stats row", () => {
    // The numbers were invented, and the counter animated them on scroll.
    const source = readFileSync(join(__dirname, "..", "LandingPage.tsx"), "utf8")
    expect(source).not.toMatch(/useCounter|statsVisible|heroStats/)
  })
})
