// @vitest-environment jsdom
/**
 * useImageFailed: a picture that fails to load takes the no-picture branch.
 * Seen through onError, or — for one that failed before hydration, which never
 * fires onError — through the ref's `complete && naturalWidth === 0` check.
 * The failure belongs to that src: a new one gets its own try.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useImageFailed } from "./useImageFailed"

function Picture({ src }: { src?: string }) {
  const { failed, imgProps } = useImageFailed(src)
  if (!src || failed) return <span data-testid="placeholder">No picture</span>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" {...imgProps} />
}

/** jsdom never loads images; make every <img> look like a broken one. */
function brokenOnArrival() {
  const proto = HTMLImageElement.prototype
  vi.spyOn(proto, "complete", "get").mockReturnValue(true)
  vi.spyOn(proto, "naturalWidth", "get").mockReturnValue(0)
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("useImageFailed", () => {
  it("an image error shows the placeholder", () => {
    const { container } = render(<Picture src="https://cdn.test/a.webp" />)
    const img = container.querySelector("img")!
    expect(img).toBeTruthy()

    fireEvent.error(img)

    expect(container.querySelector("img")).toBeNull()
    expect(screen.getByTestId("placeholder")).toBeTruthy()
  })

  it("a new src gets its own try", () => {
    const { container, rerender } = render(<Picture src="https://cdn.test/a.webp" />)
    fireEvent.error(container.querySelector("img")!)
    expect(container.querySelector("img")).toBeNull()

    rerender(<Picture src="https://cdn.test/b.webp" />)

    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/b.webp")
  })

  it("going back to the failed src still shows the placeholder", () => {
    const { container, rerender } = render(<Picture src="https://cdn.test/a.webp" />)
    fireEvent.error(container.querySelector("img")!)
    rerender(<Picture src="https://cdn.test/a.webp" />)
    expect(container.querySelector("img")).toBeNull()
  })

  it("an image that failed before React was listening falls back on mount", () => {
    brokenOnArrival()

    const { container } = render(<Picture src="https://cdn.test/gone.webp" />)

    expect(container.querySelector("img")).toBeNull()
    expect(screen.getByTestId("placeholder")).toBeTruthy()
  })

  it("an image still loading is left alone by the mount check", () => {
    // jsdom's default: a src that hasn't loaded is not `complete`.
    const { container } = render(<Picture src="https://cdn.test/slow.webp" />)
    expect(container.querySelector("img")).toBeTruthy()
  })

  it("no src is not a failure (the caller's own no-src branch)", () => {
    render(<Picture />)
    expect(screen.getByTestId("placeholder")).toBeTruthy()
  })
})
