/**
 * cardLoaderCaption — what the box under a card that is still being made says,
 * and when it moves on.
 *
 * The cycle runs forward ONCE and holds on the last caption: going round again
 * would put "Making your card…" back after "Almost ready…", which reads as a
 * restart. So the tests walk time across every boundary and well past the end.
 */

import { describe, expect, it } from "vitest"

import {
  CARD_LOADER_CAPTIONS,
  CARD_LOADER_CAPTION_MS,
  cardLoaderCaptionAt,
  cardLoaderStepAt,
  hasNextCaption,
} from "./cardLoaderCaption"

/** The caption on screen this long after the loader appeared. */
const captionAfter = (ms: number) => cardLoaderCaptionAt(cardLoaderStepAt(ms))

const [FIRST, SECOND, LAST] = CARD_LOADER_CAPTIONS

describe("the captions", () => {
  it("are three, in the order they are read", () => {
    expect(CARD_LOADER_CAPTIONS).toEqual(["Making your card…", "Adding your stats…", "Almost ready…"])
    expect(CARD_LOADER_CAPTION_MS).toBe(1200)
  })
})

describe("cardLoaderStepAt", () => {
  it("counts whole caption intervals since the loader appeared", () => {
    expect(cardLoaderStepAt(0)).toBe(0)
    expect(cardLoaderStepAt(CARD_LOADER_CAPTION_MS - 1)).toBe(0)
    expect(cardLoaderStepAt(CARD_LOADER_CAPTION_MS)).toBe(1)
    expect(cardLoaderStepAt(2 * CARD_LOADER_CAPTION_MS - 1)).toBe(1)
    expect(cardLoaderStepAt(2 * CARD_LOADER_CAPTION_MS)).toBe(2)
    expect(cardLoaderStepAt(10 * CARD_LOADER_CAPTION_MS)).toBe(10)
  })

  it("never goes below the first step", () => {
    // A clock read a hair before the start, or a negative elapsed time.
    expect(cardLoaderStepAt(-1)).toBe(0)
    expect(cardLoaderStepAt(-5000)).toBe(0)
  })
})

describe("cardLoaderCaptionAt", () => {
  it("says each caption for one interval, starting with the first", () => {
    expect(captionAfter(0)).toBe(FIRST)
    expect(captionAfter(CARD_LOADER_CAPTION_MS - 1)).toBe(FIRST)
    expect(captionAfter(CARD_LOADER_CAPTION_MS)).toBe(SECOND)
    expect(captionAfter(2 * CARD_LOADER_CAPTION_MS - 1)).toBe(SECOND)
    expect(captionAfter(2 * CARD_LOADER_CAPTION_MS)).toBe(LAST)
  })

  it("holds on the last caption past the end, rather than starting over", () => {
    expect(captionAfter(3 * CARD_LOADER_CAPTION_MS)).toBe(LAST)
    expect(captionAfter(4 * CARD_LOADER_CAPTION_MS)).toBe(LAST)
    expect(captionAfter(60_000)).toBe(LAST)
    expect(cardLoaderCaptionAt(99)).toBe(LAST)
  })

  it("reads a step out of range or between whole steps sensibly", () => {
    expect(cardLoaderCaptionAt(-1)).toBe(FIRST)
    expect(cardLoaderCaptionAt(0.9)).toBe(FIRST)
    expect(cardLoaderCaptionAt(1.5)).toBe(SECOND)
  })
})

describe("hasNextCaption", () => {
  it("is true until the last caption, and false from it on", () => {
    expect(hasNextCaption(0)).toBe(true)
    expect(hasNextCaption(1)).toBe(true)
    expect(hasNextCaption(CARD_LOADER_CAPTIONS.length - 1)).toBe(false)
    expect(hasNextCaption(CARD_LOADER_CAPTIONS.length)).toBe(false)
    expect(hasNextCaption(50)).toBe(false)
  })

  it("agrees with the captions: a step with a next one says something different from it", () => {
    for (let step = 0; step < 6; step++) {
      expect(hasNextCaption(step)).toBe(cardLoaderCaptionAt(step) !== cardLoaderCaptionAt(step + 1))
    }
  })
})
