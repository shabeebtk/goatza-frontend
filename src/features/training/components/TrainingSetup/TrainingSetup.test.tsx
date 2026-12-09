// @vitest-environment jsdom
/**
 * /training/setup. What this pins: nothing is sent until Finish, then ONE
 * PATCH with every answer, `onboarded: true` and this phone's time zone
 * (Asia/Kolkata when the phone has none), then a replace to /training; "Skip
 * for now" sends only `onboarded: true`; a failed save keeps the answers on
 * screen; a footballer starts with Ball ticked; back closes from step one and
 * steps back after; loading and a failed load block Next.
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { catalogSchema, settingsSchema } from "../../types"
import TrainingSetup from "./TrainingSetup"

const mocks = vi.hoisted(() => ({
    catalog: vi.fn(),
    settings: vi.fn(),
    mutateAsync: vi.fn(),
    pending: false,
    replace: vi.fn(),
    leave: vi.fn(),
    zone: "Europe/London" as string | null,
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn(), replace: mocks.replace, back: vi.fn() }),
    usePathname: () => "/training/setup",
}))
vi.mock("@/shared/hooks/useSmartBack", () => ({ useSmartBack: () => mocks.leave }))
vi.mock("@/shared/components/ui", () => ({
    Button: ({
        children,
        onClick,
        disabled,
        loading,
    }: {
        children: ReactNode
        onClick?: () => void
        disabled?: boolean
        loading?: boolean
    }) => (
        <button type="button" onClick={onClick} disabled={disabled || loading}>
            {children}
        </button>
    ),
    Select: ({ label, value }: { label: string; value: string }) => <output aria-label={label}>{value}</output>,
}))
vi.mock("../../hooks/useTraining", () => ({
    useTrainingCatalog: () => mocks.catalog(),
    useTrainingSettings: () => mocks.settings(),
    useUpdateTrainingSettings: () => ({ mutateAsync: mocks.mutateAsync, isPending: mocks.pending }),
}))
vi.mock("../../utils/localDate", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../utils/localDate")>()),
    deviceTimeZone: () => mocks.zone,
}))

const catalog = catalogSchema.parse({
    sports: [{ id: "football", name: "Football", is_primary: true }],
    goals: [
        { key: "first_touch", name: "First touch", sport_ids: ["football"] },
        { key: "batting", name: "Batting", sport_ids: ["cricket"] },
    ],
    spaces: [{ key: "small", label: "Small space" }],
    equipment: [
        { key: "ball", name: "Ball", sport_ids: ["football"] },
        { key: "cones", name: "Cones" },
    ],
    season_phases: [{ key: "pre", label: "Pre-season" }],
    session_minutes: [20, 40],
    limits: { routines: {}, history_days: null },
    pro: {},
})

const savedSettings = (overrides: Record<string, unknown> = {}) =>
    settingsSchema.parse({
        goals: [],
        spaces: [],
        equipment: [],
        weekly_goal: 3,
        session_minutes: 40,
        reminders_enabled: false,
        reminder_days: [0, 2, 4],
        reminder_time: "18:00",
        ...overrides,
    })

const loaded = (overrides: Record<string, unknown> = {}) => {
    mocks.catalog.mockReturnValue({ data: catalog, error: null, refetch: vi.fn() })
    mocks.settings.mockReturnValue({ data: savedSettings(overrides), error: null, refetch: vi.fn() })
}

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }))
const heading = () => screen.getByRole("heading", { level: 1 }).textContent

beforeEach(() => {
    mocks.catalog.mockReset()
    mocks.settings.mockReset()
    mocks.mutateAsync.mockReset()
    mocks.replace.mockReset()
    mocks.leave.mockReset()
    mocks.pending = false
    mocks.zone = "Europe/London"
    window.scrollTo = vi.fn() as never
})

afterEach(cleanup)

describe("loading", () => {
    it("Next waits for the catalog and settings", () => {
        mocks.catalog.mockReturnValue({ data: undefined, error: null, refetch: vi.fn() })
        mocks.settings.mockReturnValue({ data: undefined, error: null, refetch: vi.fn() })
        render(<TrainingSetup />)
        expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true)
        expect(screen.queryByRole("group", { name: "Goals" })).toBeNull()
    })

    it("a failed load offers a retry of both and blocks Next", () => {
        const catalogRefetch = vi.fn()
        const settingsRefetch = vi.fn()
        mocks.catalog.mockReturnValue({ data: undefined, error: new Error("x"), refetch: catalogRefetch })
        mocks.settings.mockReturnValue({ data: savedSettings(), error: null, refetch: settingsRefetch })
        render(<TrainingSetup />)
        expect(screen.getByText("Couldn't load the setup. Check your connection.")).toBeTruthy()
        expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true)
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(catalogRefetch).toHaveBeenCalledTimes(1)
        expect(settingsRefetch).toHaveBeenCalledTimes(1)
    })
})

describe("the three steps", () => {
    it("walks the steps without sending anything", () => {
        loaded()
        render(<TrainingSetup />)
        expect(heading()).toBe("What are you training for?")
        expect(screen.getByText("Step 1 of 3")).toBeTruthy()
        // Only the player's sport's goals.
        const goals = within(screen.getByRole("group", { name: "Goals" }))
        expect(goals.getAllByRole("button").map((b) => b.textContent)).toEqual(["First touch"])

        next()
        expect(heading()).toBe("Where do you train?")
        expect(screen.getByText("Step 2 of 3")).toBeTruthy()
        next()
        expect(heading()).toBe("Your week")
        expect(screen.getByRole("button", { name: "Finish" })).toBeTruthy()
        expect(mocks.mutateAsync).not.toHaveBeenCalled()
    })

    it("a footballer starts with Ball ticked", () => {
        loaded()
        render(<TrainingSetup />)
        next()
        const kit = within(screen.getByRole("group", { name: "Equipment you have" }))
        expect(kit.getByRole("button", { name: "Ball" }).getAttribute("aria-pressed")).toBe("true")
        expect(kit.getByRole("button", { name: "Cones" }).getAttribute("aria-pressed")).toBe("false")
    })

    it("saved equipment wins over the Ball default", () => {
        loaded({ equipment: ["cones"] })
        render(<TrainingSetup />)
        next()
        const kit = within(screen.getByRole("group", { name: "Equipment you have" }))
        expect(kit.getByRole("button", { name: "Ball" }).getAttribute("aria-pressed")).toBe("false")
        expect(kit.getByRole("button", { name: "Cones" }).getAttribute("aria-pressed")).toBe("true")
    })

    it("reminder days show only once reminders are on", () => {
        loaded()
        render(<TrainingSetup />)
        next()
        next()
        expect(screen.queryByRole("group", { name: "Reminder days" })).toBeNull()
        fireEvent.click(screen.getByRole("switch", { name: "Remind me to train" }))
        expect(screen.getByRole("group", { name: "Reminder days" })).toBeTruthy()
        expect(screen.getByRole("switch", { name: "Remind me to train" }).getAttribute("aria-checked")).toBe("true")
    })

    it("back closes from step one, and steps back after", () => {
        loaded()
        render(<TrainingSetup />)
        fireEvent.click(screen.getByRole("button", { name: "Close" }))
        expect(mocks.leave).toHaveBeenCalledTimes(1)

        next()
        // The header's arrow (the footer's Back does the same).
        fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0])
        expect(heading()).toBe("What are you training for?")
        expect(mocks.leave).toHaveBeenCalledTimes(1)
    })
})

describe("finish and skip", () => {
    it("Finish sends one PATCH with every answer, onboarded and the phone's zone, then replaces to /training", async () => {
        mocks.mutateAsync.mockResolvedValue({})
        loaded()
        render(<TrainingSetup />)

        fireEvent.click(within(screen.getByRole("group", { name: "Goals" })).getByRole("button", { name: "First touch" }))
        fireEvent.click(screen.getByRole("radio", { name: "Pre-season" }))
        next()
        fireEvent.click(screen.getByRole("button", { name: "Small space" }))
        next()
        fireEvent.click(screen.getByRole("button", { name: "More: Weekly goal" }))
        fireEvent.click(screen.getByRole("radio", { name: "20 min" }))
        fireEvent.click(screen.getByRole("switch", { name: "Remind me to train" }))
        fireEvent.click(screen.getByRole("button", { name: "Finish" }))

        await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/training"))
        expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
        expect(mocks.mutateAsync.mock.calls[0][0]).toEqual({
            goals: ["first_touch"],
            season_phase: "pre",
            spaces: ["small"],
            equipment: ["ball"],
            weekly_goal: 4,
            session_minutes: 20,
            reminders_enabled: true,
            reminder_days: [0, 2, 4],
            reminder_time: "18:00",
            onboarded: true,
            timezone: "Europe/London",
        })
    })

    it("a phone with no zone sends Asia/Kolkata", async () => {
        mocks.zone = null
        mocks.mutateAsync.mockResolvedValue({})
        loaded()
        render(<TrainingSetup />)
        next()
        next()
        fireEvent.click(screen.getByRole("button", { name: "Finish" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalled())
        expect(mocks.mutateAsync.mock.calls[0][0].timezone).toBe("Asia/Kolkata")
    })

    it("a failed Finish keeps the answers on screen and does not leave", async () => {
        mocks.mutateAsync.mockRejectedValue(new Error("nope"))
        loaded()
        render(<TrainingSetup />)
        next()
        next()
        fireEvent.click(screen.getByRole("button", { name: "Finish" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1))
        expect(mocks.replace).not.toHaveBeenCalled()
        expect(heading()).toBe("Your week")
    })

    it("Skip for now sends only onboarded", async () => {
        mocks.mutateAsync.mockResolvedValue({})
        loaded()
        render(<TrainingSetup />)
        fireEvent.click(screen.getByRole("button", { name: "Skip for now" }))
        await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/training"))
        expect(mocks.mutateAsync).toHaveBeenCalledWith({ onboarded: true })
    })

    it("Skip is off while a save is running", () => {
        mocks.pending = true
        loaded()
        render(<TrainingSetup />)
        expect((screen.getByRole("button", { name: "Skip for now" }) as HTMLButtonElement).disabled).toBe(true)
    })
})
