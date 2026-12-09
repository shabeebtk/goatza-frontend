// @vitest-environment jsdom
/**
 * Make your own drill, or edit one. What this pins: the client checks (name
 * length, category, measure, step count, a YouTube link, numeric defaults)
 * stop the request and land under their fields; the create body (trimmed
 * name, steps one per line, defaults typed in lb / yd sent in kg / metres,
 * sports only when the player has more than one); server field errors map to
 * their fields, custom_limit and other failures to the banner; edit mode
 * prefills in the player's units and resends the YouTube link only when it
 * changed; a dirty form asks before it is closed.
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { AxiosError } from "axios"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { catalogSchema, exerciseDetailSchema, type Units } from "../../types"
import CustomExerciseSheet from "./CustomExerciseSheet"

const mocks = vi.hoisted(() => ({
    create: vi.fn(),
    update: vi.fn(),
    toast: vi.fn(),
    close: vi.fn(),
    onClose: vi.fn(),
    catalog: undefined as unknown,
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("@/shared/components/ui", () => ({
    Button: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
        <button type="button" onClick={onClick}>
            {children}
        </button>
    ),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/utils/settleViewport", () => ({ settleViewport: () => Promise.resolve() }))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
    default: ({
        open,
        title,
        confirmLabel,
        cancelLabel,
        onConfirm,
        onCancel,
    }: {
        open: boolean
        title: string
        confirmLabel: string
        cancelLabel: string
        onConfirm: () => void
        onCancel: () => void
    }) =>
        open ? (
            <div role="alertdialog" aria-label={title}>
                <button type="button" onClick={onConfirm}>
                    {confirmLabel}
                </button>
                <button type="button" onClick={onCancel}>
                    {cancelLabel}
                </button>
            </div>
        ) : null,
}))
vi.mock("../TrainingSheet/TrainingSheet", () => ({
    default: ({
        title,
        children,
        footer,
        intercept,
    }: {
        title: string
        children: (c: () => void) => ReactNode
        footer: (c: () => void) => ReactNode
        intercept: () => boolean
    }) => {
        const close = () => {
            mocks.close()
            mocks.onClose()
        }
        return (
            <div role="dialog" aria-label={title}>
                <button type="button" onClick={() => !intercept() && close()}>
                    Close sheet
                </button>
                {children(close)}
                {footer(close)}
            </div>
        )
    },
}))
vi.mock("../../hooks/useTraining", () => ({
    useTrainingCatalog: () => ({ data: mocks.catalog }),
    useCreateExercise: () => ({ mutateAsync: mocks.create, isPending: false }),
    useUpdateExercise: () => ({ mutateAsync: mocks.update, isPending: false }),
}))

const field = (key: string, label: string) => ({ key, label, unit: "", decimals: 0, min: null, max: null })

const catalogWith = (sports: unknown[]) =>
    catalogSchema.parse({
        sports,
        categories: [
            { key: "ball", name: "Ball mastery", sport_ids: ["football"] },
            { key: "batting", name: "Batting", sport_ids: ["cricket"] },
            { key: "fitness", name: "Fitness", sport_ids: [] },
        ],
        measures: [
            {
                key: "weight_reps",
                label: "Weight × reps",
                fields: [field("weight_kg", "Weight"), field("reps", "Reps")],
                targets: [
                    { key: "reps", required: true },
                    { key: "weight_kg", required: false },
                ],
            },
            {
                key: "distance",
                label: "Distance",
                fields: [field("distance_m", "Distance")],
                targets: [{ key: "distance_m", required: true }],
            },
        ],
        limits: { routines: {}, history_days: null },
        pro: {},
    })

const TWO_SPORTS = [
    { id: "football", name: "Football", is_primary: true },
    { id: "cricket", name: "Cricket" },
]
const ONE_SPORT = [{ id: "football", name: "Football", is_primary: true }]

const IMPERIAL: Units = { units_weight: "lb", units_distance: "imperial" }

const created = exerciseDetailSchema.parse({ id: "ex-9", name: "Wall passes", category: { key: "ball" }, measure: "reps" })

const nameBox = () => screen.getByPlaceholderText("Wall passes") as HTMLInputElement
const submit = () => fireEvent.click(screen.getByRole("button", { name: /^(Create exercise|Save)$/ }))
const pickMeasure = (label: RegExp) => fireEvent.click(screen.getByRole("radio", { name: label }))
const pickCategory = (name: string) =>
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Category" })).getByRole("radio", { name }))

const fillValid = () => {
    fireEvent.change(nameBox(), { target: { value: "  Wall passes  " } })
    pickCategory("Ball mastery")
    pickMeasure(/^Weight × reps/)
}

beforeEach(() => {
    for (const mock of [mocks.create, mocks.update, mocks.toast, mocks.close, mocks.onClose]) mock.mockReset()
    mocks.catalog = catalogWith(TWO_SPORTS)
})

afterEach(cleanup)

describe("client checks", () => {
    it("an empty form names each missing field and sends nothing", () => {
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        submit()
        expect(screen.getByText("Use 2 to 80 characters.")).toBeTruthy()
        expect(screen.getByText("Choose a category.")).toBeTruthy()
        expect(screen.getByText("Choose how you log it.")).toBeTruthy()
        expect(mocks.create).not.toHaveBeenCalled()
        // The first problem takes the focus.
        expect(document.activeElement).toBe(nameBox())
    })

    it("too many steps, a link that isn't YouTube, a default that isn't a number", () => {
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        fillValid()
        fireEvent.change(screen.getByRole("textbox", { name: /Steps/ }), {
            target: { value: Array.from({ length: 9 }, (_, i) => `Step ${i + 1}`).join("\n") },
        })
        fireEvent.change(screen.getByRole("textbox", { name: /YouTube link/ }), { target: { value: "https://vimeo.com/1" } })
        fireEvent.change(screen.getByRole("textbox", { name: "Reps" }), { target: { value: "lots" } })
        submit()
        expect(screen.getByText("Up to 8 steps, one per line.")).toBeTruthy()
        expect(screen.getByText("Paste a YouTube link.")).toBeTruthy()
        expect(screen.getByText("Enter a number.")).toBeTruthy()
        expect(mocks.create).not.toHaveBeenCalled()
    })

    it("typing in a field clears its error", () => {
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        submit()
        expect(screen.getByText("Use 2 to 80 characters.")).toBeTruthy()
        fireEvent.change(nameBox(), { target: { value: "Wa" } })
        expect(screen.queryByText("Use 2 to 80 characters.")).toBeNull()
        expect(screen.getByText("Choose a category.")).toBeTruthy()
    })

    it("only the chosen sports' categories show; dropping the sport drops the category", () => {
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        const categories = () =>
            within(screen.getByRole("radiogroup", { name: "Category" }))
                .getAllByRole("radio")
                .map((r) => r.textContent)
        expect(categories()).toEqual(["Ball mastery", "Fitness"])
        pickCategory("Ball mastery")

        const sports = within(screen.getByRole("group", { name: "Sports" }))
        fireEvent.click(sports.getByRole("button", { name: "Cricket" }))
        fireEvent.click(sports.getByRole("button", { name: "Football" }))
        expect(categories()).toEqual(["Batting", "Fitness"])
        expect(screen.queryAllByRole("radio", { checked: true }).map((r) => r.textContent)).not.toContain("Ball mastery")
    })
})

describe("create", () => {
    it("sends the trimmed name, steps per line and defaults in kg, then toasts, closes and hands it back", async () => {
        mocks.create.mockResolvedValue(created)
        const onCreated = vi.fn()
        render(<CustomExerciseSheet onClose={vi.fn()} onCreated={onCreated} units={IMPERIAL} />)
        fillValid()
        fireEvent.click(screen.getByRole("checkbox"))
        fireEvent.click(screen.getByRole("button", { name: "More: Sets" }))
        fireEvent.change(screen.getByRole("textbox", { name: "Reps" }), { target: { value: "10" } })
        fireEvent.change(screen.getByRole("textbox", { name: "Weight (lb)" }), { target: { value: "100" } })
        fireEvent.change(screen.getByRole("textbox", { name: /Steps/ }), { target: { value: " Pass \n\n  Receive " } })
        fireEvent.change(screen.getByRole("textbox", { name: /YouTube link/ }), { target: { value: " https://youtu.be/xyz " } })
        submit()

        await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created))
        expect(mocks.create).toHaveBeenCalledTimes(1)
        expect(mocks.create.mock.calls[0][0]).toEqual({
            name: "Wall passes",
            category: "ball",
            measure: "weight_reps",
            per_side: true,
            steps: ["Pass", "Receive"],
            defaults: { sets: 4, reps: 10, weight_kg: 45.36 },
            sport_ids: ["football"],
            youtube_url: "https://youtu.be/xyz",
        })
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Exercise created", variant: "success" })
        expect(mocks.close).toHaveBeenCalledTimes(1)
    })

    it("a yard default goes up in whole metres; one sport sends no sport_ids", async () => {
        mocks.catalog = catalogWith(ONE_SPORT)
        mocks.create.mockResolvedValue(created)
        render(<CustomExerciseSheet onClose={vi.fn()} units={IMPERIAL} />)
        expect(screen.queryByRole("group", { name: "Sports" })).toBeNull()
        fireEvent.change(nameBox(), { target: { value: "Sprints" } })
        pickCategory("Fitness")
        pickMeasure(/^Distance/)
        fireEvent.change(screen.getByRole("textbox", { name: "Distance (yd)" }), { target: { value: "100" } })
        submit()

        await waitFor(() => expect(mocks.create).toHaveBeenCalled())
        const body = mocks.create.mock.calls[0][0]
        expect(body.defaults).toEqual({ sets: 3, distance_m: 91 })
        expect("sport_ids" in body).toBe(false)
        expect("youtube_url" in body).toBe(false)
    })

    it("server field errors land under their fields", async () => {
        mocks.create.mockRejectedValue(
            new AxiosError("x", "ERR_BAD_REQUEST", undefined, {}, {
                status: 400,
                data: { data: { code: "invalid", errors: { name: ["You already have one called that."], "defaults.reps": "Too many." } } },
            } as never)
        )
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        fillValid()
        submit()
        expect(await screen.findByText("You already have one called that.")).toBeTruthy()
        expect(screen.getByText("Too many.")).toBeTruthy()
        expect(mocks.close).not.toHaveBeenCalled()
    })

    it("custom_limit shows the server's sentence above the button", async () => {
        mocks.create.mockRejectedValue(
            new AxiosError("x", "ERR_BAD_REQUEST", undefined, {}, {
                status: 400,
                data: { message: "You can have up to 50 custom exercises.", data: { code: "custom_limit" } },
            } as never)
        )
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        fillValid()
        submit()
        const banner = await screen.findByText("You can have up to 50 custom exercises.")
        expect(banner.getAttribute("role")).toBe("alert")
    })

    it("offline shows the offline sentence", async () => {
        mocks.create.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"))
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        fillValid()
        submit()
        expect(await screen.findByText("You're offline. Try again when you're back online.")).toBeTruthy()
        expect(mocks.close).not.toHaveBeenCalled()
    })
})

describe("edit", () => {
    const existing = exerciseDetailSchema.parse({
        id: "ex-1",
        name: "Goblet squat",
        sport_ids: ["football"],
        category: { key: "fitness", name: "Fitness" },
        measure: "weight_reps",
        defaults: { sets: 4, reps: 8, weight_kg: 45.36 },
        steps: ["Sit back"],
        media: [{ id: "m1", kind: "youtube", youtube_id: "abc", start_seconds: 5 }],
    })

    it("prefills in the player's units", () => {
        render(<CustomExerciseSheet onClose={vi.fn()} exercise={existing} units={IMPERIAL} />)
        expect(screen.getByRole("dialog", { name: "Edit exercise" })).toBeTruthy()
        expect(nameBox().value).toBe("Goblet squat")
        expect((screen.getByRole("textbox", { name: "Weight (lb)" }) as HTMLInputElement).value).toBe("100")
        expect((screen.getByRole("textbox", { name: "Reps" }) as HTMLInputElement).value).toBe("8")
        expect((screen.getByRole("textbox", { name: /YouTube link/ }) as HTMLInputElement).value).toBe(
            "https://youtu.be/abc?t=5"
        )
    })

    it("Save PATCHes without the unchanged YouTube link, toasts and closes", async () => {
        mocks.update.mockResolvedValue(existing)
        render(<CustomExerciseSheet onClose={vi.fn()} exercise={existing} units={IMPERIAL} />)
        fireEvent.change(nameBox(), { target: { value: "Goblet squats" } })
        submit()

        await waitFor(() => expect(mocks.close).toHaveBeenCalled())
        expect(mocks.update.mock.calls[0][0]).toEqual({
            id: "ex-1",
            body: {
                name: "Goblet squats",
                category: "fitness",
                measure: "weight_reps",
                per_side: false,
                steps: ["Sit back"],
                defaults: { sets: 4, reps: 8, weight_kg: 45.36 },
                sport_ids: ["football"],
            },
        })
        expect(mocks.toast).toHaveBeenCalledWith({ title: "Exercise saved", variant: "success" })
        expect(mocks.create).not.toHaveBeenCalled()
    })

    it("a cleared YouTube link is sent as an empty string", async () => {
        mocks.update.mockResolvedValue(existing)
        render(<CustomExerciseSheet onClose={vi.fn()} exercise={existing} units={IMPERIAL} />)
        fireEvent.change(screen.getByRole("textbox", { name: /YouTube link/ }), { target: { value: "" } })
        submit()
        await waitFor(() => expect(mocks.update).toHaveBeenCalled())
        expect(mocks.update.mock.calls[0][0].body.youtube_url).toBe("")
    })

    it("a refused measure change shows under Measure", async () => {
        mocks.update.mockRejectedValue(
            new AxiosError("x", "ERR_BAD_REQUEST", undefined, {}, {
                status: 400,
                data: { data: { code: "invalid", errors: { measure: "It has been logged, so its measure is fixed." } } },
            } as never)
        )
        render(<CustomExerciseSheet onClose={vi.fn()} exercise={existing} />)
        pickMeasure(/^Distance/)
        submit()
        expect(await screen.findByText("It has been logged, so its measure is fixed.")).toBeTruthy()
    })
})

describe("closing", () => {
    it("a clean form closes at once", () => {
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        fireEvent.click(screen.getByRole("button", { name: "Close sheet" }))
        expect(mocks.close).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    it("a dirty form asks first; Keep editing keeps it, Discard closes", async () => {
        render(<CustomExerciseSheet onClose={vi.fn()} />)
        fireEvent.change(nameBox(), { target: { value: "Something" } })
        fireEvent.click(screen.getByRole("button", { name: "Close sheet" }))
        expect(screen.getByRole("alertdialog", { name: "Discard changes?" })).toBeTruthy()
        expect(mocks.close).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole("button", { name: "Keep editing" }))
        expect(screen.queryByRole("alertdialog")).toBeNull()
        expect(nameBox().value).toBe("Something")

        fireEvent.click(screen.getByRole("button", { name: "Close sheet" }))
        fireEvent.click(screen.getByRole("button", { name: "Discard" }))
        await waitFor(() => expect(mocks.close).toHaveBeenCalledTimes(1))
    })
})
