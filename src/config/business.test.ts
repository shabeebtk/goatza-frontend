import { describe, expect, it } from "vitest"

import { BUSINESS, operatedBy } from "./business"

describe("operatedBy", () => {
  it("names only the place while the seller's legal name is empty", () => {
    expect(operatedBy({ brand: "Goatza", sellerName: "", location: "Kerala, India" })).toBe(
      "Goatza is based in Kerala, India.",
    )
  })

  it("names the seller once it is filled in", () => {
    expect(
      operatedBy({ brand: "Goatza", sellerName: "A Person", location: "Kerala, India" }),
    ).toBe("Goatza is operated by A Person, Kerala, India.")
  })

  it("treats a blank name as empty", () => {
    expect(operatedBy({ brand: "Goatza", sellerName: "   ", location: "Kerala, India" })).toBe(
      "Goatza is based in Kerala, India.",
    )
  })

  it("reads the business details by default", () => {
    expect(operatedBy()).toContain(BUSINESS.location)
  })
})

describe("BUSINESS", () => {
  it("dials the number it shows", () => {
    // The tel: link and the printed number must be the same phone.
    expect(BUSINESS.supportPhone.replace(/[^\d+]/g, "")).toBe(BUSINESS.supportPhoneE164)
  })
})
