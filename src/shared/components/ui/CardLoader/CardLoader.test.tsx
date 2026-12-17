// @vitest-environment jsdom

/**
 * CardLoader — the caption cycle as it reaches the screen: one caption per
 * CARD_LOADER_CAPTION_MS, holding on the last, and starting again from the
 * first for a new image. What each step SAYS is cardLoaderCaption.test.ts's;
 * this is the timer that walks it.
 */

import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import CardLoader from "./CardLoader"
import { CARD_LOADER_CAPTIONS, CARD_LOADER_CAPTION_MS } from "./cardLoaderCaption"

vi.mock("@iconify/react", () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

const [FIRST, SECOND, LAST] = CARD_LOADER_CAPTIONS

const caption = () => screen.getByRole("status").textContent

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("CardLoader captions", () => {
  it("moves on every interval and holds on the last", () => {
    render(<CardLoader format="post" src={null} alt="Your card" />)
    expect(caption()).toBe(FIRST)

    advance(CARD_LOADER_CAPTION_MS - 1)
    expect(caption()).toBe(FIRST)
    advance(1)
    expect(caption()).toBe(SECOND)

    advance(CARD_LOADER_CAPTION_MS)
    expect(caption()).toBe(LAST)

    // Never round again to "Making your card…".
    advance(10 * CARD_LOADER_CAPTION_MS)
    expect(caption()).toBe(LAST)
  })

  it("starts from the first caption for a new image", () => {
    const { rerender } = render(<CardLoader format="post" src={null} alt="Your card" roundKey="a" />)
    // One interval at a time: each step's timer is set after the render of
    // the step before it.
    advance(CARD_LOADER_CAPTION_MS)
    advance(CARD_LOADER_CAPTION_MS)
    expect(caption()).toBe(LAST)

    rerender(<CardLoader format="post" src={null} alt="Your card" roundKey="b" />)

    expect(caption()).toBe(FIRST)
  })

  it("says it is busy while it is being made, and shows a failure instead of a caption", () => {
    const { container, rerender } = render(<CardLoader format="story" src={null} alt="Your card" />)
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("true")

    rerender(<CardLoader format="story" src={null} alt="Your card" failed />)

    expect(screen.queryByRole("status")).toBeNull()
    expect(screen.getByRole("alert").textContent).toContain("Couldn't make the image.")
  })
})
