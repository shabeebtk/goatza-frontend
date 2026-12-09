// @vitest-environment jsdom
/**
 * Settings → Training. What this pins: loading and the two kinds of load
 * failure, every change is one PATCH of just that field, the weekly goal
 * stepper commits once the taps stop (600 ms), reminder days go up sorted and
 * are locked while reminders are off, the "use this phone's time zone" offer
 * appears only when the zones differ, goals are filtered to the player's
 * sports, and Vibration shows only where the phone can vibrate.
 */

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AxiosError } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { catalogSchema, settingsSchema } from "../../types"
import TrainingSettingsPage from "./TrainingSettingsPage"

const mocks = vi.hoisted(() => ({
    settings: vi.fn(),
    catalog: vi.fn(),
    mutate: vi.fn(),
    zone: "Asia/Kolkata" as string | null,
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))

vi.mock("@/shared/components/ui", () => ({
    BackHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
    Select: ({
        label,
        options,
        value,
        onChange,
        disabled,
    }: {
        label: string
        options: { value: string; label: string }[]
        value: string
        onChange: (v: string) => void
        disabled?: boolean
    }) => (
        <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
            {options.map((o) => (
                <option key={o.value} value={o.value}>
                    {o.label}
                </option>
            ))}
        </select>
    ),
}))

vi.mock("../../hooks/useTraining", () => ({
    useTrainingSettings: () => mocks.settings(),
    useTrainingCatalog: () => mocks.catalog(),
    useUpdateTrainingSettings: () => ({ mutate: mocks.mutate, isPending: false }),
}))

vi.mock("../../utils/localDate", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../utils/localDate")>()),
    deviceTimeZone: () => mocks.zone,
}))

const catalog = catalogSchema.parse({
    sports: [{ id: "football", name: "Football", is_primary: true }],
    goals: [
        { key: "first_touch", name: "First touch", sport_ids: ["football"] },
        { key: "fitness", name: "Fitness", sport_ids: [] },
        { key: "batting", name: "Batting", sport_ids: ["cricket"] },
    ],
    spaces: [{ key: "small", label: "Small space" }],
    equipment: [{ key: "ball", name: "Ball" }],
    season_phases: [{ key: "pre", label: "Pre-season" }],
    limits: { routines: {}, history_days: null },
    pro: {},
})

const settings = (overrides: Record<string, unknown> = {}) =>
    settingsSchema.parse({
        goals: ["first_touch"],
        weekly_goal: 3,
        session_minutes: 30,
        season_phase: "pre",
        reminders_enabled: true,
        reminder_days: [0, 2, 4],
        reminder_time: "18:00",
        timezone: "Asia/Kolkata",
        sound: true,
        ...overrides,
    })

const loaded = (overrides: Record<string, unknown> = {}) => {
    mocks.settings.mockReturnValue({ data: settings(overrides), error: null, refetch: vi.fn() })
    mocks.catalog.mockReturnValue({ data: catalog })
}

beforeEach(() => {
    mocks.settings.mockReset()
    mocks.catalog.mockReset()
    mocks.mutate.mockReset()
    mocks.zone = "Asia/Kolkata"
    mocks.catalog.mockReturnValue({ data: catalog })
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
    delete (navigator as { vibrate?: unknown }).vibrate
})

describe("loading and errors", () => {
    it("shows a busy skeleton until the settings arrive", () => {
        mocks.settings.mockReturnValue({ data: undefined, error: null, refetch: vi.fn() })
        const { container } = render(<TrainingSettingsPage />)
        expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
        expect(screen.queryByRole("switch")).toBeNull()
    })

    it("offline: a connection sentence and a retry", () => {
        const refetch = vi.fn()
        mocks.settings.mockReturnValue({ data: undefined, error: new AxiosError("Network Error", "ERR_NETWORK"), refetch })
        render(<TrainingSettingsPage />)
        expect(screen.getByText("Couldn't load your training settings. Check your connection.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(refetch).toHaveBeenCalledTimes(1)
    })

    it("a server refusal shows the server's sentence", () => {
        const error = new AxiosError("x", "ERR_BAD_REQUEST", undefined, {}, {
            status: 403,
            data: { message: "Training is for players." },
        } as never)
        mocks.settings.mockReturnValue({ data: undefined, error, refetch: vi.fn() })
        render(<TrainingSettingsPage />)
        expect(screen.getByText("Training is for players.")).toBeTruthy()
    })
})

describe("changes", () => {
    it("a switch sends just that field", () => {
        loaded()
        render(<TrainingSettingsPage />)
        fireEvent.click(screen.getByRole("switch", { name: "Sound" }))
        fireEvent.click(screen.getByRole("switch", { name: "Show training on my profile" }))
        expect(mocks.mutate.mock.calls).toEqual([[{ sound: false }], [{ show_on_profile: true }]])
    })

    it("units and rest", () => {
        loaded()
        render(<TrainingSettingsPage />)
        fireEvent.click(screen.getByRole("radio", { name: "lb" }))
        fireEvent.click(screen.getByRole("radio", { name: "Yards" }))
        fireEvent.click(within(screen.getByRole("radiogroup", { name: "Rest between sets" })).getByRole("radio", { name: "1:30" }))
        expect(mocks.mutate.mock.calls).toEqual([
            [{ units_weight: "lb" }],
            [{ units_distance: "imperial" }],
            [{ rest_default_seconds: 90 }],
        ])
    })

    it("season 'Not set' sends an empty phase", () => {
        loaded()
        render(<TrainingSettingsPage />)
        const season = screen.getByRole("radiogroup", { name: "Season" })
        expect(within(season).getByRole("radio", { name: "Pre-season" }).getAttribute("aria-checked")).toBe("true")
        fireEvent.click(within(season).getByRole("radio", { name: "Not set" }))
        expect(mocks.mutate).toHaveBeenCalledWith({ season_phase: "" })
    })

    it("goals are only the player's sports' (or every sport's)", () => {
        loaded()
        render(<TrainingSettingsPage />)
        const goals = within(screen.getAllByRole("group", { name: "Goals" }).at(-1)!)
        const names = goals.getAllByRole("button").map((b) => b.textContent)
        expect(names).toEqual(["First touch", "Fitness"])
        fireEvent.click(goals.getByRole("button", { name: "Fitness" }))
        expect(mocks.mutate).toHaveBeenCalledWith({ goals: ["first_touch", "fitness"] })
    })

    it("the weekly goal commits once the taps stop", () => {
        vi.useFakeTimers()
        loaded()
        render(<TrainingSettingsPage />)
        const more = screen.getByRole("button", { name: "More: Weekly goal" })
        fireEvent.click(more)
        fireEvent.click(screen.getByRole("button", { name: "More: Weekly goal" }))
        expect(screen.getByText("5 sessions a week")).toBeTruthy()
        expect(mocks.mutate).not.toHaveBeenCalled()

        act(() => {
            vi.advanceTimersByTime(599)
        })
        expect(mocks.mutate).not.toHaveBeenCalled()
        act(() => {
            vi.advanceTimersByTime(1)
        })
        expect(mocks.mutate).toHaveBeenCalledTimes(1)
        expect(mocks.mutate).toHaveBeenCalledWith({ weekly_goal: 5 })
    })
})

describe("reminders", () => {
    it("days go up sorted; the time is a choice", () => {
        loaded()
        render(<TrainingSettingsPage />)
        const days = within(screen.getByRole("group", { name: "Reminder days" }))
        expect(days.getByRole("button", { name: "Mon" }).getAttribute("aria-pressed")).toBe("true")
        fireEvent.click(days.getByRole("button", { name: "Tue" }))
        expect(mocks.mutate).toHaveBeenCalledWith({ reminder_days: [0, 1, 2, 4] })

        fireEvent.change(screen.getByRole("combobox", { name: "Time" }), { target: { value: "07:00" } })
        expect(mocks.mutate).toHaveBeenLastCalledWith({ reminder_time: "07:00" })
    })

    it("days and time are locked while reminders are off", () => {
        loaded({ reminders_enabled: false })
        render(<TrainingSettingsPage />)
        const days = within(screen.getByRole("group", { name: "Reminder days" })).getAllByRole("button") as HTMLButtonElement[]
        expect(days.every((d) => d.disabled)).toBe(true)
        expect((screen.getByRole("combobox", { name: "Time" }) as HTMLSelectElement).disabled).toBe(true)
        fireEvent.click(screen.getByRole("switch", { name: "Remind me to train" }))
        expect(mocks.mutate).toHaveBeenCalledWith({ reminders_enabled: true })
    })

    it("offers this phone's zone only when it differs", () => {
        mocks.zone = "Europe/London"
        loaded()
        render(<TrainingSettingsPage />)
        expect(screen.getByText(/Times are in Asia\/Kolkata\./)).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Use this phone's time zone (Europe/London)" }))
        expect(mocks.mutate).toHaveBeenCalledWith({ timezone: "Europe/London" })
    })

    it("no offer when the phone is in the training zone", () => {
        loaded()
        render(<TrainingSettingsPage />)
        expect(screen.queryByRole("button", { name: /Use this phone's time zone/ })).toBeNull()
    })
})

describe("vibration", () => {
    it("is hidden where the phone can't vibrate", () => {
        loaded()
        render(<TrainingSettingsPage />)
        expect(screen.queryByRole("switch", { name: "Vibration" })).toBeNull()
    })

    it("shows where it can", () => {
        Object.defineProperty(navigator, "vibrate", { value: vi.fn(), configurable: true, writable: true })
        loaded()
        render(<TrainingSettingsPage />)
        fireEvent.click(screen.getByRole("switch", { name: "Vibration" }))
        expect(mocks.mutate).toHaveBeenCalledWith({ vibration: false })
    })
})
