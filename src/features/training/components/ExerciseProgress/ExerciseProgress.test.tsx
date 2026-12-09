// @vitest-environment jsdom
/**
 * A drill's progress chart. What this pins: x is real time (uneven dates stay
 * uneven); the metric, bucket and range chips change the query; a locked
 * range opens the upgrade sheet and keeps the range; per side is two lines
 * with a label at each end; the best is a dashed line; "Lower is better" for
 * a time to beat; the first → latest wording; the empty and limited states;
 * role="img" with a sentence and a hidden table; the tooltip on a tap, the
 * arrow keys, and closing.
 */

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { exerciseProgressSchema, type ExerciseProgress as Progress } from "../../types"
import ExerciseProgress from "./ExerciseProgress"

type Call = { id: string; choice: { metric: string | null; bucket: number | null; days: number }; options?: { enabled?: boolean } }

const mocks = vi.hoisted(() => ({
    calls: [] as Call[],
    query: {} as Record<string, unknown>,
    historyDays: 90 as number | null,
    upgrade: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("../../hooks/useTraining", () => ({
    useExerciseProgress: (id: string, choice: Call["choice"], options?: Call["options"]) => {
        mocks.calls.push({ id, choice, options })
        return mocks.query
    },
    useTrainingCatalog: () => ({ data: { limits: { history_days: mocks.historyDays } } }),
}))
vi.mock("../../hooks/useTrainingUnits", () => ({
    useTrainingUnits: () => ({
        units: { units_weight: "kg", units_distance: "metric" },
        timeZone: "Asia/Kolkata",
        today: "2026-12-06",
        settings: undefined,
    }),
}))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))

const point = (date: string, value: number, session_id: string) => ({ date, value, session_id })

const progress = (overrides: Record<string, unknown> = {}): Progress =>
    exerciseProgressSchema.parse({
        metric: { key: "most_in_time", label: "Most in 30s", field: "count", best: "max" },
        metrics: [{ key: "most_in_time", label: "Most in time", field: "count", best: "max" }],
        buckets: [{ bucket: 30, label: "Most in 30s", sessions: 3 }],
        bucket: 30,
        per_side: false,
        series: [
            {
                side: "",
                points: [point("2026-09-08", 31, "s-1"), point("2026-09-09", 40, "s-2"), point("2026-12-06", 48, "s-3")],
            },
        ],
        pb: { value: 48, achieved_on: "2026-12-06", side: "" },
        range: { days_requested: 90, days_shown: 90, limited: false },
        ...overrides,
    })

const answer = (data: Progress | undefined, overrides: Record<string, unknown> = {}) => ({
    data,
    isPending: false,
    isError: false,
    isPlaceholderData: false,
    refetch: vi.fn(),
    ...overrides,
})

const BALL = { id: "ex-1", category: { key: "ball_mastery" } }

/** `null` = no answer yet. */
const show = (data: Progress | null = progress(), logged = true, overrides: Record<string, unknown> = {}) => {
    mocks.query = answer(data ?? undefined, overrides)
    return render(<ExerciseProgress exercise={BALL} logged={logged} />)
}

const lastChoice = () => mocks.calls[mocks.calls.length - 1].choice

const xs = (testId: string) =>
    (screen.getByTestId(testId).getAttribute("points") ?? "")
        .split(" ")
        .map((pair) => Number(pair.split(",")[0]))

beforeEach(() => {
    mocks.calls = []
    mocks.historyDays = 90
    mocks.upgrade.mockReset()
})

afterEach(cleanup)

describe("the line", () => {
    it("places sessions by real time: two days apart are close, the third is far", () => {
        show()
        const [a, b, c] = xs("series-one")
        expect(a).toBe(0)
        expect(b).toBeCloseTo(100 / 89)
        expect(c).toBe(100)
    })

    it("draws the all-time best as a dashed reference line with its value", () => {
        show()
        expect(screen.getByTestId("pb-line")).toBeTruthy()
        expect(screen.getByText("Best 48 touches")).toBeTruthy()
    })

    it("says first → latest and the change in words", () => {
        show()
        expect(screen.getByText("First 31 touches → latest 48 touches")).toBeTruthy()
        expect(screen.getByText("+17 touches")).toBeTruthy()
        expect(screen.queryByText("Lower is better")).toBeNull()
    })

    it("a time to beat says Lower is better, and the change as faster", () => {
        show(
            progress({
                metric: { key: "fastest", label: "Fastest", field: "seconds", best: "min" },
                metrics: [{ key: "fastest", label: "Fastest", field: "seconds", best: "min" }],
                buckets: [],
                bucket: 0,
                series: [{ side: "", points: [point("2026-11-01", 12.85, "s-1"), point("2026-12-01", 12.43, "s-2")] }],
                pb: { value: 12.43, achieved_on: "2026-12-01", side: "" },
            })
        )
        expect(screen.getByText("Lower is better")).toBeTruthy()
        expect(screen.getByText("0.42 s faster")).toBeTruthy()
        expect(screen.getByRole("img", { name: "Best 12.43 s, down from 12.85 s over 90 days." })).toBeTruthy()
    })

    it("per side: two lines, a label at each line's end, a legend, a change each", () => {
        show(
            progress({
                metric: { key: "most_reps", label: "Most reps", field: "reps", best: "max" },
                metrics: [{ key: "most_reps", label: "Most reps", field: "reps", best: "max" }],
                buckets: [],
                bucket: 0,
                per_side: true,
                series: [
                    { side: "left", points: [point("2026-11-01", 15, "s-1"), point("2026-12-01", 20, "s-2")] },
                    { side: "right", points: [point("2026-11-01", 14, "s-1"), point("2026-12-01", 18, "s-2")] },
                ],
                pb: { value: 20, achieved_on: "2026-12-01", side: "left" },
            })
        )
        expect(screen.getByTestId("series-left")).toBeTruthy()
        expect(screen.getByTestId("series-right")).toBeTruthy()
        expect(screen.queryByTestId("series-one")).toBeNull()
        // The legend, the end labels and the change rows each name both sides.
        expect(screen.getAllByText("Left").length).toBeGreaterThanOrEqual(3)
        expect(screen.getAllByText("Right").length).toBeGreaterThanOrEqual(3)
        expect(screen.getByText("+5 reps")).toBeTruthy()
        expect(screen.getByText("+4 reps")).toBeTruthy()
        const table = screen.getByRole("table")
        expect(within(table).getByRole("columnheader", { name: "Left" })).toBeTruthy()
        expect(within(table).getByRole("columnheader", { name: "Right" })).toBeTruthy()
    })
})

describe("accessibility", () => {
    it("the chart is an image with a sentence, and a hidden table has every session", () => {
        show()
        expect(screen.getByRole("img", { name: "Best 48 touches in 30 s, up from 31 touches over 90 days." })).toBeTruthy()
        const table = screen.getByRole("table")
        const rows = within(table).getAllByRole("row")
        expect(rows).toHaveLength(4)
        expect(within(rows[1]).getByText("8 Sep")).toBeTruthy()
        expect(within(rows[3]).getByText("48 touches")).toBeTruthy()
    })
})

describe("chips", () => {
    it("asks for 90 days of the default metric first", () => {
        show()
        expect(mocks.calls[0]).toMatchObject({ id: "ex-1", choice: { metric: null, bucket: null, days: 90 }, options: { enabled: true } })
        expect(screen.getByRole("button", { name: "3M, 3 months" }).getAttribute("aria-pressed")).toBe("true")
    })

    it("a range chip changes the query", () => {
        show()
        fireEvent.click(screen.getByRole("button", { name: "1M, 1 month" }))
        expect(lastChoice()).toEqual({ metric: null, bucket: null, days: 30 })
    })

    it("a range past the free history shows a lock + Pro, opens the sheet and keeps the range", () => {
        show()
        const locked = screen.getByRole("button", { name: "6M, 6 months, Pro" })
        expect(locked.getAttribute("aria-haspopup")).toBe("dialog")
        expect(screen.getByRole("button", { name: "All, All time, Pro" })).toBeTruthy()
        fireEvent.click(locked)
        expect(mocks.upgrade).toHaveBeenCalledWith("history")
        expect(lastChoice().days).toBe(90)
        expect(screen.getByRole("button", { name: "3M, 3 months" }).getAttribute("aria-pressed")).toBe("true")
    })

    it("with no history limit nothing is locked", () => {
        mocks.historyDays = null
        show()
        fireEvent.click(screen.getByRole("button", { name: "All, All time" }))
        expect(mocks.upgrade).not.toHaveBeenCalled()
        expect(lastChoice().days).toBe(0)
    })

    it("a metric chip changes the query and clears the bucket", () => {
        show(
            progress({
                metric: { key: "heaviest", label: "Heaviest", field: "weight_kg", best: "max" },
                metrics: [
                    { key: "heaviest", label: "Heaviest", field: "weight_kg", best: "max" },
                    { key: "best_set", label: "Best set", field: "volume_kg", best: "max" },
                ],
                buckets: [],
                bucket: 0,
            })
        )
        expect(screen.getByRole("button", { name: "Heaviest" }).getAttribute("aria-pressed")).toBe("true")
        fireEvent.click(screen.getByRole("button", { name: "Best set" }))
        expect(lastChoice()).toEqual({ metric: "best_set", bucket: null, days: 90 })
    })

    it("bucket chips by their short label change the query", () => {
        show(
            progress({
                buckets: [
                    { bucket: 30, label: "Most in 30s", sessions: 3 },
                    { bucket: 60, label: "Most in 60s", sessions: 1 },
                ],
            })
        )
        const group = screen.getByRole("group", { name: "Time limit" })
        expect(within(group).getByRole("button", { name: "30 s" }).getAttribute("aria-pressed")).toBe("true")
        fireEvent.click(within(group).getByRole("button", { name: "60 s" }))
        expect(lastChoice()).toEqual({ metric: "most_in_time", bucket: 60, days: 90 })
    })

    it("one bucket or one metric shows no chips for it", () => {
        show()
        expect(screen.queryByRole("group", { name: "Time limit" })).toBeNull()
        expect(screen.queryByRole("group", { name: "What to chart" })).toBeNull()
    })

    it("keeps the last chart on screen, dimmed, while the next answer is on its way", () => {
        const { container } = show(progress(), true, { isPlaceholderData: true })
        expect(container.querySelector("[data-stale]")).toBeTruthy()
        expect(screen.getByTestId("series-one")).toBeTruthy()
    })
})

describe("empty and limited", () => {
    it("a drill never logged says so and asks for nothing", () => {
        show(null, false, { isPending: true })
        expect(screen.getByText("Log this drill twice to see your progress.")).toBeTruthy()
        expect(mocks.calls[0].options).toEqual({ enabled: false })
        expect(screen.queryByRole("group", { name: "Range" })).toBeNull()
    })

    it("one session in the range is not a line yet", () => {
        show(progress({ series: [{ side: "", points: [point("2026-12-01", 31, "s-1")] }] }))
        expect(screen.getByText("Log this drill twice to see your progress.")).toBeTruthy()
        expect(screen.queryByTestId("series-one")).toBeNull()
        expect(screen.getByRole("group", { name: "Range" })).toBeTruthy()
    })

    it("a bucketed metric with nothing logged yet is empty", () => {
        show(progress({ bucket: null, buckets: [], series: [{ side: "", points: [] }], pb: null }))
        expect(screen.getByText("Log this drill twice to see your progress.")).toBeTruthy()
    })

    it("a clipped range says older sessions are kept, with the way to Pro", () => {
        show(progress({ range: { days_requested: 365, days_shown: 90, limited: true } }))
        expect(screen.getByText("Older sessions are kept. See them with Pro.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "See plans" }))
        expect(mocks.upgrade).toHaveBeenCalledWith("history")
    })

    it("a failed first load offers a retry", () => {
        const refetch = vi.fn()
        show(null, true, { isError: true, refetch })
        expect(screen.getByText("Couldn't load your progress.")).toBeTruthy()
    })
})

describe("the tooltip", () => {
    const hit = () => screen.getByTestId("progress-hit")
    const layout = (element: HTMLElement) => {
        element.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 176, right: 200, bottom: 176, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    }

    it("a tap pins the nearest session: its date, value and Open session", () => {
        show()
        layout(hit())
        fireEvent.click(hit(), { clientX: 3 })
        const tip = screen.getByRole("status")
        expect(within(tip).getByText("Wed 9 Sep")).toBeTruthy()
        expect(within(tip).getByText("40 touches")).toBeTruthy()
        expect(within(tip).getByRole("link", { name: "Open session" }).getAttribute("href")).toBe("/training/history/s-2")
    })

    it("a tap outside closes it; so does a second tap on the same point", () => {
        show()
        layout(hit())
        fireEvent.click(hit(), { clientX: 199 })
        expect(within(screen.getByRole("status")).getByText("48 touches")).toBeTruthy()
        act(() => {
            fireEvent.pointerDown(document.body)
        })
        expect(screen.queryByRole("status")).toBeNull()

        fireEvent.click(hit(), { clientX: 199 })
        expect(screen.getByRole("status")).toBeTruthy()
        fireEvent.click(hit(), { clientX: 199 })
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("the arrow keys move between sessions; Escape closes", () => {
        show()
        fireEvent.keyDown(hit(), { key: "ArrowLeft" })
        expect(within(screen.getByRole("status")).getByText("48 touches")).toBeTruthy()
        fireEvent.keyDown(hit(), { key: "ArrowLeft" })
        expect(within(screen.getByRole("status")).getByText("40 touches")).toBeTruthy()
        fireEvent.keyDown(hit(), { key: "Home" })
        expect(within(screen.getByRole("status")).getByText("31 touches")).toBeTruthy()
        fireEvent.keyDown(hit(), { key: "Escape" })
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("per side, the tooltip lists both sides of the session", () => {
        show(
            progress({
                metric: { key: "most_reps", label: "Most reps", field: "reps", best: "max" },
                buckets: [],
                bucket: 0,
                per_side: true,
                series: [
                    { side: "left", points: [point("2026-11-01", 15, "s-1"), point("2026-12-01", 20, "s-2")] },
                    { side: "right", points: [point("2026-11-01", 14, "s-1"), point("2026-12-01", 18, "s-2")] },
                ],
                pb: null,
            })
        )
        fireEvent.keyDown(hit(), { key: "End" })
        const tip = screen.getByRole("status")
        expect(within(tip).getByText("20 reps")).toBeTruthy()
        expect(within(tip).getByText("18 reps")).toBeTruthy()
        expect(within(tip).getByText("Left")).toBeTruthy()
        expect(within(tip).getByText("Right")).toBeTruthy()
    })
})
