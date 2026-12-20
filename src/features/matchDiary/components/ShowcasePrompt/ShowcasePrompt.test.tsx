// @vitest-environment jsdom

/** "Show your season on your profile?": asked when the server says, answered once. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { matchDiarySettingsSchema } from "../../types"
import ShowcasePrompt from "./ShowcasePrompt"

const { read, patch, show } = vi.hoisted(() => ({ read: vi.fn(), patch: vi.fn(), show: vi.fn() }))
vi.mock("../../services/matches.api", async (original) => ({
    ...(await original<typeof import("../../services/matches.api")>()),
    fetchMatchDiarySettingsApi: read,
    updateMatchDiarySettingsApi: patch,
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show }) }))

const settings = (overrides = {}) =>
    matchDiarySettingsSchema.parse({
        showcase_summary: false,
        current_streak_weeks: 0,
        longest_streak_weeks: 0,
        last_logged_at: null,
        should_prompt_showcase: true,
        updated_at: "2026-05-09T18:00:00Z",
        ...overrides,
    })

const start = () =>
    render(
        <QueryClientProvider client={new QueryClient()}>
            <ShowcasePrompt />
        </QueryClientProvider>
    )
const QUESTION = "Show your season on your profile?"

beforeEach(() => {
    read.mockReset().mockResolvedValue(settings())
    patch.mockReset().mockResolvedValue(settings({ should_prompt_showcase: false }))
    show.mockClear()
})
afterEach(cleanup)

it("turns the showcase on, says so, and goes", async () => {
    start()
    await screen.findByText(QUESTION)
    read.mockResolvedValue(settings({ showcase_summary: true, should_prompt_showcase: false }))
    fireEvent.click(screen.getByRole("button", { name: "Show it" }))
    await waitFor(() => expect(screen.queryByText(QUESTION)).toBeNull())
    expect(patch).toHaveBeenCalledWith({ showcase_summary: true })
    expect(show).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Your season is on your profile" })
    )
})

it("is told 'Not now' once, and goes without turning anything on", async () => {
    start()
    await screen.findByText(QUESTION)
    read.mockResolvedValue(settings({ should_prompt_showcase: false }))
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    await waitFor(() => expect(screen.queryByText(QUESTION)).toBeNull())
    expect(patch).toHaveBeenCalledWith({ dismiss_showcase_prompt: true })
})

it("does not ask when the server says not to", async () => {
    read.mockResolvedValue(settings({ should_prompt_showcase: false }))
    start()
    await waitFor(() => expect(read).toHaveBeenCalled())
    expect(screen.queryByText(QUESTION)).toBeNull()
})
