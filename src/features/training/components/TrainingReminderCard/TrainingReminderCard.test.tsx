// @vitest-environment jsdom
/**
 * Settings → Notifications → Training reminders: a skeleton while it loads,
 * a retry when it can't, and the two switches (each one PATCH of its own
 * field) with the days and time linking to /settings/training.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import TrainingReminderCard from "./TrainingReminderCard"

const mocks = vi.hoisted(() => ({
    query: {} as Record<string, unknown>,
    mutate: vi.fn(),
    refetch: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("../../hooks/useTraining", () => ({
    useTrainingSettings: () => mocks.query,
    useUpdateTrainingSettings: () => ({ mutate: mocks.mutate }),
}))

const settings = (overrides = {}) => ({
    reminders_enabled: true,
    reminder_days: [0, 2, 4],
    reminder_time: "18:30",
    streak_nudge: false,
    ...overrides,
})

beforeEach(() => {
    mocks.mutate.mockReset()
    mocks.refetch.mockReset()
    mocks.query = { data: settings(), isLoading: false, isError: false, refetch: mocks.refetch, isRefetching: false }
})

afterEach(cleanup)

describe("TrainingReminderCard", () => {
    it("shows a skeleton while it loads", () => {
        mocks.query = { ...mocks.query, data: undefined, isLoading: true }
        render(<TrainingReminderCard />)

        expect(screen.getByTestId("training-reminders-skeleton")).toBeTruthy()
        expect(screen.queryByRole("switch")).toBeNull()
    })

    it("offers a retry when the settings can't be read", () => {
        mocks.query = { ...mocks.query, data: undefined, isError: true }
        render(<TrainingReminderCard />)

        expect(screen.getByRole("alert").textContent).toContain("Couldn't load your training reminders.")
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(mocks.refetch).toHaveBeenCalledTimes(1)
    })

    it("shows both switches as they are, and when", () => {
        render(<TrainingReminderCard />)

        // The section's heading and the switch's label.
        expect(screen.getAllByText("Training reminders")).toHaveLength(2)
        expect(screen.getByRole("switch", { name: "Training reminders" }).getAttribute("aria-checked")).toBe("true")
        expect(screen.getByRole("switch", { name: "Streak reminder" }).getAttribute("aria-checked")).toBe("false")
        const when = screen.getByRole("link", { name: /When/ })
        expect(when.getAttribute("href")).toBe("/settings/training")
        expect(when.textContent).toMatch(/Mon, Wed, Fri at 6:30\s?pm/i)
    })

    it("each switch changes only its own field", () => {
        render(<TrainingReminderCard />)

        fireEvent.click(screen.getByRole("switch", { name: "Training reminders" }))
        expect(mocks.mutate).toHaveBeenLastCalledWith({ reminders_enabled: false })

        fireEvent.click(screen.getByRole("switch", { name: "Streak reminder" }))
        expect(mocks.mutate).toHaveBeenLastCalledWith({ streak_nudge: true })
        expect(mocks.mutate).toHaveBeenCalledTimes(2)
    })

    it("says every day when every day is on", () => {
        mocks.query = { ...mocks.query, data: settings({ reminder_days: [0, 1, 2, 3, 4, 5, 6] }) }
        render(<TrainingReminderCard />)
        expect(screen.getByRole("link", { name: /When/ }).textContent).toContain("Every day at")
    })
})
