// @vitest-environment jsdom
/**
 * Locations: the Directions button is icon-only, so its aria-label is the
 * only thing a screen reader hears; it names the branch it goes to. No
 * "Primary" tag anywhere: the first branch simply comes first.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { ProfileLocation } from "../../profileSections"
import LocationsSection from "./LocationsSection"

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))

const branch = (overrides: Partial<ProfileLocation> = {}): ProfileLocation => ({
  id: "loc-1",
  name: "Thana Turf",
  address: "Thana Road",
  city: "Kannur",
  state: "Kerala",
  country_code: "IN",
  latitude: 11.87,
  longitude: 75.37,
  is_primary: true,
  ...overrides,
})

afterEach(cleanup)

describe("LocationsSection", () => {
  it("labels the icon-only Directions link with the branch's name", () => {
    render(<LocationsSection locations={[branch()]} />)

    const link = screen.getByRole("link", { name: "Directions to Thana Turf" })
    expect(link.getAttribute("href")).toBe(
      "https://www.google.com/maps/search/?api=1&query=11.87,75.37"
    )
    expect(link.getAttribute("target")).toBe("_blank")
    // Icon only: no visible word competes with the label.
    expect(link.textContent).toBe("")
  })

  it("falls back to the address when the branch has no name", () => {
    render(
      <LocationsSection
        locations={[branch({ name: "", latitude: null, longitude: null })]}
      />
    )

    const link = screen.getByRole("link", { name: "Directions to Thana Road" })
    expect(link.getAttribute("href")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Thana%20Road%2C%20Kannur"
    )
  })

  it("has no Directions link with neither a pin nor an address", () => {
    render(
      <LocationsSection
        locations={[branch({ address: "", latitude: null, longitude: null })]}
      />
    )

    expect(screen.queryByRole("link")).toBeNull()
  })

  it("never tags a branch Primary, even with several", () => {
    const { container } = render(
      <LocationsSection
        locations={[branch(), branch({ id: "loc-2", name: "Talap Ground", is_primary: false })]}
      />
    )
    fireEvent.click(screen.getByRole("button", { expanded: false }))

    expect(screen.getByRole("link", { name: "Directions to Talap Ground" })).toBeTruthy()
    expect(container.textContent).not.toMatch(/primary/i)
  })
})
