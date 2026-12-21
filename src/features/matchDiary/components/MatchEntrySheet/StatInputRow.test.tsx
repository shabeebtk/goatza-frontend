// @vitest-environment jsdom

/**
 * StatInputRow's limit: + stops at `max`, − never does, and typing is never
 * clamped (typing "12" goes through "1", so a typed value over the limit is the
 * form's error instead).
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { makeStatField } from "../../testing"
import StatInputRow from "./StatInputRow"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

afterEach(cleanup)

const FIELD = makeStatField()

const renderRow = (props: { value: string; max?: number; limitNoteId?: string }) => {
    const onChange = vi.fn()
    render(<StatInputRow field={FIELD} onChange={onChange} {...props} />)
    const plus = screen.getByRole("button", { name: "One more Goals" }) as HTMLButtonElement
    const minus = screen.getByRole("button", { name: "One less Goals" }) as HTMLButtonElement
    return { onChange, plus, minus }
}

describe("StatInputRow's limit", () => {
    it("disables + at the limit and points it at the note", () => {
        const { plus, minus } = renderRow({ value: "2", max: 2, limitNoteId: "note-1" })
        expect(plus.disabled).toBe(true)
        expect(plus.getAttribute("aria-describedby")).toBe("note-1")
        expect(minus.disabled).toBe(false)
    })

    it("keeps + on below the limit, and with no limit", () => {
        const below = renderRow({ value: "1", max: 2, limitNoteId: "note-1" })
        expect(below.plus.disabled).toBe(false)
        expect(below.plus.getAttribute("aria-describedby")).toBeNull()
        fireEvent.click(below.plus)
        expect(below.onChange).toHaveBeenCalledWith({ value: "2", note: null })
        cleanup()

        expect(renderRow({ value: "40" }).plus.disabled).toBe(false)
    })

    it("treats a blank as 0, so a 0–0 stops + at once", () => {
        expect(renderRow({ value: "", max: 0 }).plus.disabled).toBe(true)
    })

    it("never clamps what is typed", () => {
        const { onChange } = renderRow({ value: "1", max: 2 })
        fireEvent.change(screen.getByLabelText(/^Goals/), { target: { value: "12" } })
        expect(onChange).toHaveBeenCalledWith({ value: "12", note: null })
    })
})
