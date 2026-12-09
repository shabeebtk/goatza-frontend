// @vitest-environment jsdom
/**
 * /training/library. What this pins: the filters start from the URL and every
 * change goes back into it (replace, no scroll), search waits 300 ms after the
 * typing stops, the list's loading / error / two different empty states,
 * rows deduped across pages, "load more" failing offers a retry, the filters
 * sheet applies together (and "Fits my setup" waits for setup), a sport switch
 * drops a category that doesn't fit it, and a created drill opens.
 */

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { catalogSchema, exerciseItemSchema } from "../../types"
import TrainingLibrary from "./TrainingLibrary"

const mocks = vi.hoisted(() => ({
    list: vi.fn(),
    home: vi.fn(),
    replace: vi.fn(),
    push: vi.fn(),
    fetchNextPage: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: mocks.push, replace: mocks.replace, back: vi.fn() }),
    usePathname: () => "/training/library",
}))
vi.mock("@/shared/components/ui", () => ({
    BackHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
    Button: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
        <button type="button" onClick={onClick}>
            {children}
        </button>
    ),
    Select: ({
        options,
        value,
        onChange,
        "aria-label": label,
    }: {
        options: { value: string; label: string }[]
        value: string
        onChange: (v: string) => void
        "aria-label": string
    }) => (
        <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
            {options.map((o) => (
                <option key={o.value} value={o.value}>
                    {o.label}
                </option>
            ))}
        </select>
    ),
}))
vi.mock("@/features/posts/hooks/useLoadMoreSentinel", () => ({ useLoadMoreSentinel: () => vi.fn() }))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({
        title,
        onClose,
        children,
        footer,
    }: {
        title: string
        onClose: () => void
        children: (close: () => void) => ReactNode
        footer?: (close: () => void) => ReactNode
    }) => (
        <div role="dialog" aria-label={title}>
            {children(onClose)}
            {footer?.(onClose)}
        </div>
    ),
}))
vi.mock("../CustomExerciseSheet/CustomExerciseSheet", () => ({
    default: ({ onCreated }: { onCreated: (e: { id: string }) => void }) => (
        <div role="dialog" aria-label="Create exercise">
            <button type="button" onClick={() => onCreated({ id: "new-1" })}>
                Fake create
            </button>
        </div>
    ),
}))
vi.mock("../../hooks/useTraining", () => ({
    useExercises: (filters: unknown) => mocks.list(filters),
    useTrainingCatalog: () => ({ data: catalog }),
    useTrainingHome: () => mocks.home(),
    useTrainingSettings: () => ({ data: undefined }),
}))

const catalog = catalogSchema.parse({
    sports: [
        { id: "football", name: "Football", is_primary: true },
        { id: "cricket", name: "Cricket" },
    ],
    categories: [
        { key: "ball", name: "Ball mastery", sport_ids: ["football"] },
        { key: "batting", name: "Batting", sport_ids: ["cricket"] },
        { key: "fitness", name: "Fitness", sport_ids: [] },
    ],
    levels: [{ key: "beginner", label: "Beginner" }],
    measures: [{ key: "reps", label: "Reps", fields: [] }],
    limits: { routines: {}, history_days: null },
    pro: {},
})

const exercise = (id: string, name: string) =>
    exerciseItemSchema.parse({ id, name, category: { key: "ball", name: "Ball mastery" }, measure: "reps" })

const listOf = (pages: ReturnType<typeof exercise>[][], extra: Record<string, unknown> = {}) => ({
    data: { pages: pages.map((results) => ({ results, next_cursor: null })) },
    isError: false,
    refetch: vi.fn(),
    fetchNextPage: mocks.fetchNextPage,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    ...extra,
})

const open = (search = "") => {
    window.history.replaceState({}, "", `/training/library${search}`)
    return render(<TrainingLibrary />)
}

beforeEach(() => {
    mocks.list.mockReset()
    mocks.home.mockReset()
    mocks.replace.mockReset()
    mocks.push.mockReset()
    mocks.fetchNextPage.mockReset()
    mocks.home.mockReturnValue({ data: { onboarded: true } })
    mocks.list.mockReturnValue(listOf([[exercise("e1", "Toe taps")]]))
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe("the URL", () => {
    it("starts from the query string", () => {
        open("?tab=mine&level=beginner&q=toe")
        expect(screen.getByRole("tab", { name: "My exercises" }).getAttribute("aria-selected")).toBe("true")
        expect(screen.getByRole("button", { name: "Filters, 1 on" })).toBeTruthy()
        expect((screen.getByRole("searchbox", { name: "Search drills" }) as HTMLInputElement).value).toBe("toe")
        expect(mocks.list).toHaveBeenLastCalledWith(
            expect.objectContaining({ mine: true, level: "beginner", q: "toe", category: undefined })
        )
    })

    it("a tab or a category goes into the URL without scrolling", () => {
        open()
        fireEvent.click(screen.getByRole("tab", { name: "My exercises" }))
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/library?tab=mine", { scroll: false })
        fireEvent.click(screen.getByRole("radio", { name: "Ball mastery" }))
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/library?tab=mine&category=ball", { scroll: false })
        // A second tap on the chosen category clears it.
        fireEvent.click(screen.getByRole("radio", { name: "Ball mastery" }))
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/library?tab=mine", { scroll: false })
    })

    it("only the sport's categories (and every-sport ones) show", () => {
        open()
        const chips = within(screen.getByRole("radiogroup", { name: "Category" })).getAllByRole("radio")
        expect(chips.map((c) => c.textContent)).toEqual(["All", "Ball mastery", "Fitness"])
    })

    it("switching sport drops a category that doesn't fit it", () => {
        open("?category=ball")
        fireEvent.change(screen.getByRole("combobox", { name: "Sport" }), { target: { value: "cricket" } })
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/library?sport=cricket", { scroll: false })
    })

    it("search follows the box 300 ms after the typing stops", () => {
        vi.useFakeTimers()
        open()
        const box = screen.getByRole("searchbox", { name: "Search drills" })
        fireEvent.change(box, { target: { value: "jug" } })
        act(() => {
            vi.advanceTimersByTime(200)
        })
        fireEvent.change(box, { target: { value: "juggle" } })
        act(() => {
            vi.advanceTimersByTime(299)
        })
        expect(mocks.replace).not.toHaveBeenCalled()
        act(() => {
            vi.advanceTimersByTime(1)
        })
        expect(mocks.replace).toHaveBeenCalledTimes(1)
        expect(mocks.replace).toHaveBeenCalledWith("/training/library?q=juggle", { scroll: false })
    })
})

describe("the list", () => {
    it("loading is a busy skeleton", () => {
        mocks.list.mockReturnValue({ ...listOf([]), data: undefined })
        const { container } = open()
        expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
    })

    it("a failed load offers a retry", () => {
        const refetch = vi.fn()
        mocks.list.mockReturnValue({ ...listOf([]), data: undefined, isError: true, refetch })
        open()
        expect(screen.getByText("Couldn't load the library.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(refetch).toHaveBeenCalledTimes(1)
    })

    it("rows link to the exercise and are deduped across pages", () => {
        mocks.list.mockReturnValue(
            listOf([
                [exercise("e1", "Toe taps"), exercise("e2", "Wall passes")],
                [exercise("e2", "Wall passes"), exercise("e3", "Juggling")],
            ])
        )
        open()
        const links = screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/training/exercises/"))
        expect(links.map((a) => a.getAttribute("href"))).toEqual([
            "/training/exercises/e1",
            "/training/exercises/e2",
            "/training/exercises/e3",
        ])
    })

    it("My exercises, empty and unfiltered: invites making one", () => {
        mocks.list.mockReturnValue(listOf([[]]))
        open("?tab=mine")
        expect(screen.getByText("Make your own drill: name it and pick how you log it.")).toBeTruthy()
        const createButtons = screen.getAllByRole("button", { name: "Create exercise" })
        fireEvent.click(createButtons[createButtons.length - 1])
        expect(screen.getByRole("dialog", { name: "Create exercise" })).toBeTruthy()
    })

    it("filtered and empty: Clear filters empties the query and the box", () => {
        mocks.list.mockReturnValue(listOf([[]]))
        open("?q=zzz&level=beginner&sport=football")
        expect(screen.getByText("No drills match these filters.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
        expect(mocks.replace).toHaveBeenLastCalledWith("/training/library?sport=football", { scroll: false })
        expect((screen.getByRole("searchbox", { name: "Search drills" }) as HTMLInputElement).value).toBe("")
    })

    it("empty with no filter on All: no Clear button", () => {
        mocks.list.mockReturnValue(listOf([[]]))
        open()
        expect(screen.getByText("No drills match these filters.")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull()
    })

    it("a failed next page offers a retry", () => {
        mocks.list.mockReturnValue(listOf([[exercise("e1", "Toe taps")]], { isFetchNextPageError: true, hasNextPage: true }))
        open()
        expect(screen.getByText("Couldn't load more drills")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(mocks.fetchNextPage).toHaveBeenCalledWith({ cancelRefetch: false })
    })
})

describe("sheets", () => {
    it("the filters sheet applies its choices together", () => {
        open()
        fireEvent.click(screen.getByRole("button", { name: "Filters" }))
        const sheet = within(screen.getByRole("dialog", { name: "Filters" }))
        fireEvent.click(sheet.getByRole("radio", { name: "Beginner" }))
        fireEvent.click(sheet.getByRole("radio", { name: "Reps" }))
        expect(mocks.replace).not.toHaveBeenCalled()
        fireEvent.click(sheet.getByRole("button", { name: "Show results" }))
        expect(mocks.replace).toHaveBeenCalledWith("/training/library?level=beginner&measure=reps", { scroll: false })
        expect(screen.queryByRole("dialog", { name: "Filters" })).toBeNull()
    })

    it("'Fits my setup' waits for setup", () => {
        mocks.home.mockReturnValue({ data: { onboarded: false } })
        open()
        fireEvent.click(screen.getByRole("button", { name: "Filters" }))
        expect(screen.getByText("Set up your training first to use this.")).toBeTruthy()
        expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true)
    })

    it("a created drill opens", () => {
        open()
        fireEvent.click(screen.getByRole("button", { name: "Create exercise" }))
        fireEvent.click(screen.getByRole("button", { name: "Fake create" }))
        expect(mocks.push).toHaveBeenCalledWith("/training/exercises/new-1")
    })
})
