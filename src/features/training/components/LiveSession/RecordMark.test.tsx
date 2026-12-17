// @vitest-environment jsdom
/**
 * The trophy on a set's box when it beats last time: an image with its words,
 * since the icon alone says nothing to a screen reader. It brings its own
 * LazyMotion, so it renders anywhere without a provider above it.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import RecordMark, { RECORD_LABEL } from "./RecordMark"

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))

afterEach(cleanup)

describe("RecordMark", () => {
  it("is a trophy named Better than last time", () => {
    render(<RecordMark />)

    const mark = screen.getByRole("img", { name: "Better than last time" })
    expect(RECORD_LABEL).toBe("Better than last time")
    expect(mark.getAttribute("title")).toBe(RECORD_LABEL)
    expect(mark.querySelector("[data-icon='mdi:trophy']")).toBeTruthy()
  })
})
