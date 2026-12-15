// @vitest-environment jsdom
/**
 * placement="auto": the onboarding identity step's location field sits right
 * above a sticky Continue footer, in a body that scrolls and CLIPS an absolute
 * list. With too little room below and more above, the list opens upward.
 */

import { afterEach, describe, expect, it } from "vitest"

import { shouldOpenUp } from "./LocationPicker"

const rect = (top: number, bottom: number) =>
  ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect

const layout = (box: [number, number], input: [number, number]) => {
  const scroller = document.createElement("div")
  scroller.style.overflowY = "auto"
  const field = document.createElement("input")
  scroller.appendChild(field)
  document.body.appendChild(scroller)
  scroller.getBoundingClientRect = () => rect(...box)
  field.getBoundingClientRect = () => rect(...input)
  return field
}

afterEach(() => {
  document.body.innerHTML = ""
})

describe("shouldOpenUp", () => {
  it("opens up when the input is near the bottom of the clipping box", () => {
    // Box 0..700, input 600..640: 60px below, 600 above.
    expect(shouldOpenUp(layout([0, 700], [600, 640]))).toBe(true)
  })

  it("opens down when there is room below", () => {
    expect(shouldOpenUp(layout([0, 700], [100, 140]))).toBe(false)
  })

  it("stays down when there is no more room above than below", () => {
    // A short box: 100 below, 80 above — up would be worse.
    expect(shouldOpenUp(layout([0, 220], [80, 120]))).toBe(false)
  })
})
