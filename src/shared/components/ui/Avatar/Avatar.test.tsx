// @vitest-environment jsdom
/**
 * Avatar: a photo that fails to load is no photo. The circle shows the
 * initials (or, with none, a neutral person glyph), never the browser's
 * broken-image icon or alt text spilling out of it ("Kozhiko Footba").
 */

import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import Avatar from "./Avatar"

vi.mock("@iconify/react", () => ({
  Icon: ({ icon }: { icon: string }) => <svg data-icon={icon} />,
}))
vi.mock("@/features/plans/components/ProBadge/ProBadge", () => ({ default: () => null }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const SRC = "https://cdn.test/users/kozhikode.webp"

describe("Avatar", () => {
  it("shows the photo while it loads", () => {
    const { container } = render(<Avatar src={SRC} alt="Kozhikode Football" initials="KF" />)
    expect(container.querySelector("img")?.getAttribute("src")).toBe(SRC)
  })

  it("an image error shows the initials, with no <img> and no alt text on screen", () => {
    const { container } = render(<Avatar src={SRC} alt="Kozhikode Football" initials="KF" />)

    fireEvent.error(container.querySelector("img")!)

    expect(container.querySelector("img")).toBeNull()
    expect(container.textContent).toBe("KF")
    // The name is kept for assistive tech, as for an avatar with no photo.
    expect(container.querySelector("[aria-label='Kozhikode Football']")).toBeTruthy()
  })

  it("with no initials, a failed photo is the person glyph, not an empty circle", () => {
    const { container } = render(<Avatar src={SRC} alt="Someone" />)

    fireEvent.error(container.querySelector("img")!)

    expect(container.querySelector("svg[data-icon='mdi:account']")).toBeTruthy()
    expect(container.textContent).toBe("")
  })

  it("no photo and blank initials is the person glyph too", () => {
    const { container } = render(<Avatar initials="  " />)
    expect(container.querySelector("svg[data-icon='mdi:account']")).toBeTruthy()
  })

  it("a new src resets the failure", () => {
    const { container, rerender } = render(<Avatar src={SRC} initials="KF" />)
    fireEvent.error(container.querySelector("img")!)
    expect(container.querySelector("img")).toBeNull()

    rerender(<Avatar src={`${SRC}?v=2`} initials="KF" />)

    expect(container.querySelector("img")?.getAttribute("src")).toBe(`${SRC}?v=2`)
  })

  it("a photo that failed before hydration (complete, naturalWidth 0) falls back on mount", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true)
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0)

    const { container } = render(<Avatar src={SRC} alt="Kozhikode Football" initials="KF" />)

    expect(container.querySelector("img")).toBeNull()
    expect(container.textContent).toBe("KF")
  })
})
