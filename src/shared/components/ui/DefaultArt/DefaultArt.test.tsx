// @vitest-environment jsdom
/**
 * DefaultArt: the picture for a slot with no picture. Decorative (the art is
 * hidden from screen readers, never what is laid on it), and deterministic: the
 * same seed draws the same picture on every render, which is what keeps a
 * server-rendered CV cover from flickering on hydration.
 */

import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import DefaultArt, { type DefaultArtVariant } from "./DefaultArt"

afterEach(cleanup)

const VARIANTS: DefaultArtVariant[] = ["cover", "poster", "tile"]

const html = (variant: DefaultArtVariant, seed?: string | number | null) => {
  const { container } = render(<DefaultArt variant={variant} seed={seed} />)
  const out = container.innerHTML
  cleanup()
  return out
}

const artOf = (container: HTMLElement) => container.querySelector("[data-glow]") as HTMLElement

describe("DefaultArt", () => {
  it.each(VARIANTS)("draws an svg for the %s variant, hidden from screen readers", (variant) => {
    const { container } = render(<DefaultArt variant={variant} seed="abc" />)
    const root = container.firstElementChild as HTMLElement

    expect(root.getAttribute("data-default-art")).toBe(variant)
    expect(root.getAttribute("aria-hidden")).toBeNull()

    const art = artOf(container)
    expect(art.getAttribute("aria-hidden")).toBe("true")
    const svg = art.querySelector("svg")!
    expect(svg).toBeTruthy()
    expect(svg.getAttribute("focusable")).toBe("false")
    // The markings: the outline, the centre circle, the box.
    expect(svg.querySelectorAll("circle").length).toBeGreaterThan(0)
    expect(svg.querySelectorAll("path").length).toBeGreaterThan(0)
  })

  it("hides only the art: children laid on top are visible and readable", () => {
    const { container, getByText } = render(
      <DefaultArt variant="tile" seed="r1">
        <span>Sat</span>
        <span>9</span>
      </DefaultArt>
    )
    const child = getByText("Sat")
    expect(child.closest("[aria-hidden]")).toBeNull()
    // The art layer comes first, so the children paint over it.
    const root = container.firstElementChild!
    expect(root.firstElementChild).toBe(artOf(container))
    expect(root.textContent).toBe("Sat9")
  })

  it.each(VARIANTS)("the same seed draws the same %s on every render", (variant) => {
    expect(html(variant, "8f2c")).toBe(html(variant, "8f2c"))
    expect(html(variant, 42)).toBe(html(variant, "42"))
  })

  it.each(VARIANTS)("different seeds draw different %s pictures", (variant) => {
    const seeds = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]
    const outputs = new Set(seeds.map((seed) => html(variant, seed)))
    expect(outputs.size).toBeGreaterThan(1)
  })

  it("with no seed, each variant draws its designed default", () => {
    for (const seed of [undefined, null, ""]) {
      const { container } = render(<DefaultArt variant="cover" seed={seed} />)
      expect(artOf(container).getAttribute("data-glow")).toBe("tr")
      expect(artOf(container).getAttribute("data-flip")).toBe("none")
      cleanup()
    }
  })

  it("the poster keeps its goalmouth at the bottom: never flipped vertically, lit from the top", () => {
    for (let i = 0; i < 40; i++) {
      const { container } = render(<DefaultArt variant="poster" seed={`trial-${i}`} />)
      const art = artOf(container)
      expect(["none", "x"]).toContain(art.getAttribute("data-flip"))
      expect(["tl", "tr"]).toContain(art.getAttribute("data-glow"))
      const svg = art.querySelector("svg")!
      expect(svg.getAttribute("preserveAspectRatio")).toBe("xMidYMax slice")
      expect(svg.querySelector("g")!.getAttribute("transform")).toBe("matrix(0 -1 1 0 0 105)")
      cleanup()
    }
  })

  it("the cover and the tile crop a landscape pitch, centred", () => {
    for (const variant of ["cover", "tile"] as const) {
      const { container } = render(<DefaultArt variant={variant} seed="x" />)
      const svg = container.querySelector("svg")!
      expect(svg.getAttribute("preserveAspectRatio")).toBe("xMidYMid slice")
      expect(svg.querySelector("g")!.getAttribute("transform")).toBeNull()
      cleanup()
    }
  })

  it("each variant frames a different part of the pitch", () => {
    const boxes = VARIANTS.map((variant) => {
      const { container } = render(<DefaultArt variant={variant} />)
      const box = container.querySelector("svg")!.getAttribute("viewBox")
      cleanup()
      return box
    })
    expect(new Set(boxes).size).toBe(3)
  })

  it("holds no ids, so two on one server-rendered page cannot collide", () => {
    const { container } = render(
      <>
        <DefaultArt variant="cover" seed="a" />
        <DefaultArt variant="poster" seed="b" />
      </>
    )
    expect(container.querySelectorAll("[id]").length).toBe(0)
  })

  it("renders a span root inside phrasing content, with the caller's class", () => {
    const { container } = render(<DefaultArt variant="tile" as="span" className="mine" />)
    const root = container.firstElementChild as HTMLElement
    expect(root.tagName).toBe("SPAN")
    expect(root.className).toContain("mine")
  })
})
