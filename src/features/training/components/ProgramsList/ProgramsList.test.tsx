// @vitest-environment jsdom
/**
 * /training/programs. What this pins: a card per program linking to its page
 * (level, "4 weeks · 3 days a week · ~25 min", what it needs); the Pro badge
 * on a locked one; the player's place in one ("In progress" + the bar + "2 of
 * 12 days", or "Completed"); the empty and error states; the sport filter
 * (the primary sport first, only with more than one sport).
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AxiosError } from "axios"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { catalogSchema, programItemSchema, type Catalog, type ProgramItem } from "../../types"
import ProgramsList from "./ProgramsList"

const mocks = vi.hoisted(() => ({
    list: {} as Record<string, unknown>,
    catalog: undefined as unknown,
    calls: [] as { sportId: string | null; options?: { enabled?: boolean } }[],
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("@/shared/components/ui", () => ({
    BackHeader: ({ title }: { title: string }) => <header>{title}</header>,
    Select: ({
        options,
        value,
        onChange,
        "aria-label": label,
    }: {
        options: { value: string; label: string }[]
        value: string
        onChange: (value: string) => void
        "aria-label": string
    }) => (
        <div role="group" aria-label={label}>
            {options.map((option) => (
                <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
                    {option.label}
                </button>
            ))}
        </div>
    ),
}))
vi.mock("../../hooks/useTraining", () => ({
    usePrograms: (sportId: string | null, options?: { enabled?: boolean }) => {
        mocks.calls.push({ sportId, options })
        return mocks.list
    },
    useTrainingCatalog: () => ({ data: mocks.catalog, isPending: false }),
}))

const catalog = (sports: { id: string; name: string; is_primary?: boolean }[] = []): Catalog =>
    catalogSchema.parse({
        sports,
        levels: [{ key: "beginner", label: "Beginner" }],
        equipment: [{ key: "ball", name: "Ball", icon: "mdi:soccer" }],
        limits: { routines: {}, history_days: 90 },
        pro: {},
    })

const summary = (overrides: Record<string, unknown> = {}) => ({
    program_id: "p-1",
    name: "First touch",
    status: "active",
    done_days: 2,
    total_days: 12,
    progress: 0.1667,
    current_day: { id: "d-3", week: 1, order: 3, title: "Ball work" },
    ...overrides,
})

const program = (overrides: Record<string, unknown> = {}): ProgramItem =>
    programItemSchema.parse({
        id: "p-1",
        name: "First touch",
        level: "beginner",
        weeks_count: 4,
        days_count: 12,
        days_per_week: 3,
        estimated_minutes: 25,
        equipment: ["ball"],
        ...overrides,
    })

const listOf = (data: ProgramItem[] | undefined, overrides: Record<string, unknown> = {}) => ({
    data,
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
})

const card = (name: string) => screen.getByRole("link", { name: new RegExp(name) })

beforeEach(() => {
    mocks.calls = []
    mocks.catalog = catalog([{ id: "football", name: "Football", is_primary: true }])
    mocks.list = listOf([])
})

afterEach(cleanup)

describe("the list", () => {
    it("a card per program, each opening its page, with its level, shape and needs", () => {
        mocks.list = listOf([program(), program({ id: "p-2", name: "Weak foot", estimated_minutes: null, equipment: [] })])
        render(<ProgramsList />)
        const first = card("First touch")
        expect(first.getAttribute("href")).toBe("/training/programs/p-1")
        expect(within(first).getByText("Beginner")).toBeTruthy()
        expect(within(first).getByText("4 weeks · 3 days a week · ~25 min")).toBeTruthy()
        expect(within(first).getByText("Needs Ball")).toBeTruthy()
        const second = card("Weak foot")
        expect(second.getAttribute("href")).toBe("/training/programs/p-2")
        expect(within(second).getByText("4 weeks · 3 days a week")).toBeTruthy()
        expect(within(second).queryByText(/Needs/)).toBeNull()
    })

    it("a locked program carries the Pro badge, an open one doesn't", () => {
        mocks.list = listOf([program({ id: "p-2", name: "Pro finishing", locked: true, access: "pro" }), program()])
        render(<ProgramsList />)
        expect(within(card("Pro finishing")).getByRole("img", { name: "Goatza Pro" })).toBeTruthy()
        expect(within(card("First touch")).queryByRole("img", { name: "Goatza Pro" })).toBeNull()
    })

    it("one the player follows: In progress, the bar and the days done", () => {
        mocks.list = listOf([program({ enrollment: summary() })])
        render(<ProgramsList />)
        const row = card("First touch")
        expect(within(row).getByText("In progress")).toBeTruthy()
        const bar = within(row).getByRole("progressbar", { name: "2 of 12 days" })
        expect(bar.getAttribute("aria-valuenow")).toBe("17")
        expect(within(row).getByText("2 of 12 days")).toBeTruthy()
        expect(within(row).queryByText("Completed")).toBeNull()
    })

    it("one the player finished: Completed, no bar", () => {
        mocks.list = listOf([program({ enrollment: summary({ status: "completed", done_days: 12, progress: 1 }) })])
        render(<ProgramsList />)
        const row = card("First touch")
        expect(within(row).getByText("Completed")).toBeTruthy()
        expect(within(row).queryByText("In progress")).toBeNull()
        expect(within(row).queryByRole("progressbar")).toBeNull()
    })

    it("none yet: says they're on their way", () => {
        render(<ProgramsList />)
        expect(screen.getByText("Programs are on their way.")).toBeTruthy()
        expect(screen.queryByRole("link")).toBeNull()
    })

    it("loading is busy; a failure offers a retry", () => {
        mocks.list = listOf(undefined, { isPending: true })
        const { unmount } = render(<ProgramsList />)
        expect(screen.getByRole("list", { name: "Loading programs" }).getAttribute("aria-busy")).toBe("true")
        unmount()

        const refetch = vi.fn()
        const error = new AxiosError("refused", "ERR_BAD_RESPONSE", undefined, undefined, { status: 500, data: {} } as never)
        mocks.list = listOf(undefined, { isError: true, error, refetch })
        render(<ProgramsList />)
        expect(screen.getByText("Couldn't load the programs.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(refetch).toHaveBeenCalledTimes(1)
    })
})

describe("the sport", () => {
    it("one sport: no filter, the server's list as it is", () => {
        render(<ProgramsList />)
        expect(screen.queryByRole("group", { name: "Sport" })).toBeNull()
        expect(mocks.calls[0]).toEqual({ sportId: null, options: { enabled: true } })
    })

    it("several: the primary sport first, then whichever is picked", () => {
        mocks.catalog = catalog([
            { id: "cricket", name: "Cricket" },
            { id: "football", name: "Football", is_primary: true },
        ])
        render(<ProgramsList />)
        expect(mocks.calls[0].sportId).toBe("football")
        const select = screen.getByRole("group", { name: "Sport" })
        fireEvent.click(within(select).getByRole("button", { name: "Cricket" }))
        expect(mocks.calls[mocks.calls.length - 1].sportId).toBe("cricket")
    })
})
