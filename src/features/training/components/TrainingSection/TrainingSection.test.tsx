// @vitest-environment jsdom
/**
 * Training on a profile. A visitor sees only what the player chose to show,
 * and the server's single 404 (hidden, not a player, blocked) draws nothing,
 * so hidden and none look the same. The owner sees an invitation before the
 * first session, a muted card with "Show on my profile" while hidden (an
 * optimistic PATCH that rolls back), and the settings link once shown. The
 * logged-out profile never asks.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { TrainingSummary } from "../../types"
import TrainingSection, { summaryLines } from "./TrainingSection"

const mocks = vi.hoisted(() => ({
    get: vi.fn(),
    patch: vi.fn(),
    toast: vi.fn(),
    publicProfile: false,
}))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, patch: mocks.patch } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/features/profile/context/PublicProfileContext", () => ({ usePublicProfile: () => mocks.publicProfile }))

const summary = (overrides: Partial<TrainingSummary> = {}): TrainingSummary => ({
    username: "aravind10",
    is_owner: false,
    shown: true,
    per_week: 2.5,
    sessions_4w: 10,
    total_sessions: 46,
    current_streak_weeks: 4,
    longest_streak_weeks: 6,
    since: "2026-03-14",
    ...overrides,
})

const answer = (data: TrainingSummary) => ({ data: { data } })

const renderSection = (isOwn = false, visible?: boolean) =>
    render(
        <QueryClientProvider
            client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
        >
            <TrainingSection username="aravind10" isOwn={isOwn} visible={visible} />
        </QueryClientProvider>
    )

beforeEach(() => {
    mocks.get.mockReset()
    mocks.patch.mockReset()
    mocks.toast.mockReset()
    mocks.publicProfile = false
})

afterEach(cleanup)

describe("summaryLines", () => {
    it("reads the week, the streak and the total since", () => {
        expect(summaryLines(summary())).toEqual(["2.5 sessions a week", "4-week streak", "46 sessions since Mar 2026"])
    })

    it("shows the streak only from two weeks", () => {
        expect(summaryLines(summary({ current_streak_weeks: 1 }))).toEqual(["2.5 sessions a week", "46 sessions since Mar 2026"])
    })

    it("speaks of one session, and leaves out the date it doesn't have", () => {
        expect(summaryLines(summary({ per_week: 1, total_sessions: 1, current_streak_weeks: 0, since: null }))).toEqual([
            "1 session a week",
            "1 session",
        ])
    })
})

describe("a visitor", () => {
    it("sees the summary the player shows, asked for by username", async () => {
        mocks.get.mockResolvedValue(answer(summary()))
        renderSection()

        expect(await screen.findByRole("heading", { name: "Training" })).toBeTruthy()
        expect(screen.getByText("2.5 sessions a week")).toBeTruthy()
        expect(screen.getByText("4-week streak")).toBeTruthy()
        expect(mocks.get.mock.calls[0][0]).toContain("/summary/aravind10")
        // Nothing of the owner's.
        expect(screen.queryByRole("link", { name: "Open" })).toBeNull()
        expect(screen.queryByText("Visible on your profile")).toBeNull()
    })

    it("sees nothing at all on the server's 404", async () => {
        mocks.get.mockRejectedValue({ response: { status: 404, data: {} } })
        const { container } = renderSection()

        await waitFor(() => expect(mocks.get).toHaveBeenCalled())
        await waitFor(() => expect(container.innerHTML).toBe(""))
    })

    it("sees nothing for a player who hasn't trained", async () => {
        mocks.get.mockResolvedValue(answer(summary({ total_sessions: 0, per_week: 0, current_streak_weeks: 0 })))
        const { container } = renderSection()

        await waitFor(() => expect(mocks.get).toHaveBeenCalled())
        expect(container.innerHTML).toBe("")
    })

    it("is never asked when the profile says it is hidden", async () => {
        // `training_summary_visible: false`: the request would only be a 404.
        const { container } = renderSection(false, false)

        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(container.innerHTML).toBe("")
        expect(mocks.get).not.toHaveBeenCalled()
    })

    it("is asked when the profile says it is visible", async () => {
        mocks.get.mockResolvedValue(answer(summary()))
        renderSection(false, true)

        expect(await screen.findByRole("heading", { name: "Training" })).toBeTruthy()
    })

    it("is never asked on the logged-out profile", () => {
        mocks.publicProfile = true
        const { container } = renderSection()

        expect(container.innerHTML).toBe("")
        expect(mocks.get).not.toHaveBeenCalled()
    })
})

describe("the owner", () => {
    it("is invited to train before the first session", async () => {
        mocks.get.mockResolvedValue(answer(summary({ is_owner: true, total_sessions: 0, per_week: 0 })))
        renderSection(true)

        const invitation = await screen.findByRole("link", { name: /Train with drills, routines and a weekly streak\./ })
        expect(invitation.getAttribute("href")).toBe("/training")
    })

    it("sees it is visible, with the way to the settings", async () => {
        mocks.get.mockResolvedValue(answer(summary({ is_owner: true })))
        renderSection(true)

        expect(await screen.findByText("Visible on your profile")).toBeTruthy()
        expect(screen.getByRole("link", { name: "Training settings" }).getAttribute("href")).toBe("/settings/training")
        expect(screen.getByRole("link", { name: "Open" }).getAttribute("href")).toBe("/training")
    })

    it("while hidden: a muted card only they can see, shown at once on a tap", async () => {
        mocks.get.mockResolvedValue(answer(summary({ is_owner: true, shown: false })))
        let resolve: (value: unknown) => void = () => {}
        mocks.patch.mockImplementation(() => new Promise((ok) => (resolve = ok)))
        const { container } = renderSection(true)

        expect(await screen.findByText("Only you can see this.")).toBeTruthy()
        expect(container.querySelector("[data-muted]")).not.toBeNull()

        fireEvent.click(screen.getByRole("button", { name: "Show on my profile" }))

        expect(await screen.findByText("Visible on your profile")).toBeTruthy()
        expect(container.querySelector("[data-muted]")).toBeNull()
        expect(mocks.patch.mock.calls[0][1]).toEqual({ show_on_profile: true })

        mocks.get.mockResolvedValue(answer(summary({ is_owner: true, shown: true })))
        resolve({ data: { data: {} } })
        await waitFor(() => expect(screen.queryByText("Only you can see this.")).toBeNull())
    })

    it("goes back to hidden, with a toast, when the change is refused", async () => {
        mocks.get.mockResolvedValue(answer(summary({ is_owner: true, shown: false })))
        mocks.patch.mockRejectedValue({ response: { status: 500, data: {} } })
        renderSection(true)

        fireEvent.click(await screen.findByRole("button", { name: "Show on my profile" }))

        await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "error" })))
        expect(await screen.findByText("Only you can see this.")).toBeTruthy()
    })

    it("is a visitor on somebody else's profile, whatever the payload says", async () => {
        mocks.get.mockResolvedValue(answer(summary({ is_owner: true, shown: false })))
        renderSection(false)

        expect(await screen.findByText("2.5 sessions a week")).toBeTruthy()
        expect(screen.queryByText("Only you can see this.")).toBeNull()
        expect(screen.queryByRole("button", { name: "Show on my profile" })).toBeNull()
    })
})
