// @vitest-environment jsdom
/**
 * A routine's or a program's thumb: its photo when there is one, otherwise the
 * pitch artwork (DefaultArt, tile) with the card's icon on it. A photo that
 * fails to load takes the artwork's branch, exactly as no photo does.
 */

import { cleanup, fireEvent, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { programItemSchema, routineItemSchema } from "../../types"
import ProgramCard from "../ProgramCard/ProgramCard"
import RoutineCard from "./RoutineCard"

vi.mock("next/link", () => ({
    default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
        <a href={href} className={className}>
            {children}
        </a>
    ),
}))
vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <svg data-icon={icon} />,
}))

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
})

const THUMB = "https://cdn.test/training/thumb.webp"

const routine = (thumb_url: string | null) =>
    routineItemSchema.parse({ id: "r-1", name: "Ball mastery", exercises_count: 6, estimated_minutes: 25, thumb_url })

const program = (thumb_url: string | null) =>
    programItemSchema.parse({ id: "p-1", name: "Speed block", weeks_count: 4, days_count: 12, thumb_url })

const CARDS = [
    ["RoutineCard", (thumb: string | null) => <RoutineCard routine={routine(thumb)} />],
    ["ProgramCard", (thumb: string | null) => <ProgramCard program={program(thumb)} catalog={undefined} />],
] as const

describe.each(CARDS)("%s thumb", (_name, card) => {
    it("no thumb draws the tile artwork with the card's icon on it", () => {
        const { container } = render(card(null))
        const art = container.querySelector("[data-default-art='tile']")
        expect(art).toBeTruthy()
        // A span: the thumb is inside a link.
        expect(art!.tagName).toBe("SPAN")
        expect(art!.querySelector("svg[data-icon]")).toBeTruthy()
        expect(container.querySelector("img")).toBeNull()
    })

    it("a thumb photo draws no artwork", () => {
        const { container } = render(card(THUMB))
        expect(container.querySelector(`img[src='${THUMB}']`)).toBeTruthy()
        expect(container.querySelector("[data-default-art]")).toBeNull()
    })

    it("a thumb that fails to load renders exactly as no thumb", () => {
        const none = render(card(null)).container.innerHTML
        cleanup()

        const { container } = render(card(THUMB))
        fireEvent.error(container.querySelector("img")!)
        expect(container.querySelector("img")).toBeNull()
        expect(container.innerHTML).toBe(none)
    })

    it("one that failed before hydration falls back on mount", () => {
        vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true)
        vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0)

        const { container } = render(card(THUMB))
        expect(container.querySelector("img")).toBeNull()
        expect(container.querySelector("[data-default-art='tile']")).toBeTruthy()
    })
})
