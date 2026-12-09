// @vitest-environment jsdom
/**
 * /challenges. What this pins: the list is read as the person; Active,
 * Upcoming and Past each show only with cards, in that order; nothing at all
 * is the calm "New challenges are on their way." sentence; skeleton cards
 * while loading; a failed load offers Try again, which reads again; an inline
 * Join reads the list again. The real hooks run against a mocked api client.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { challengeView, joinedView, pastView, upcomingView } from "../../__fixtures__/challenges"
import ChallengesPage, { EMPTY_CHALLENGES } from "./ChallengesPage"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("@/shared/components/ui", () => ({
    BackHeader: ({ title, fallback }: { title: string; fallback: string }) => <h1 data-fallback={fallback}>{title}</h1>,
    Button: ({ children, onClick, "aria-label": label }: { children: ReactNode; onClick?: () => void; "aria-label"?: string }) => (
        <button type="button" onClick={onClick} aria-label={label}>
            {children}
        </button>
    ),
}))

const ok = (data: unknown) => ({ data: { data } })

const renderPage = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
            <ChallengesPage />
        </QueryClientProvider>,
    )

const headings = () => screen.queryAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)

beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.toast.mockReset()
})

afterEach(cleanup)

describe("ChallengesPage", () => {
    it("reads the list as the person, under a Challenges header that falls back to /training", async () => {
        mocks.get.mockResolvedValue(ok({ active: [challengeView()], upcoming: [], past: [] }))
        renderPage()

        await screen.findByRole("heading", { name: "Active" })
        expect(mocks.get).toHaveBeenCalledWith("/badges/challenges", { actor: { type: "user" } })
        const header = screen.getByRole("heading", { level: 1 })
        expect(header.textContent).toBe("Challenges")
        expect(header.getAttribute("data-fallback")).toBe("/training")
    })

    it("shows each section only when it has cards, in order", async () => {
        mocks.get.mockResolvedValue(ok({ active: [joinedView()], upcoming: [], past: [pastView()] }))
        renderPage()

        await screen.findByRole("heading", { name: "Active" })
        expect(headings()).toEqual(["Active", "Past"])

        const active = screen.getByRole("region", { name: "Active" })
        expect(within(active).getByRole("link", { name: "January Kickoff" })).toBeTruthy()
        const past = screen.getByRole("region", { name: "Past" })
        expect(within(past).getByRole("link", { name: "December Dash" })).toBeTruthy()
        expect(past.textContent).toContain("Ended")
    })

    it("all three when all three have cards", async () => {
        mocks.get.mockResolvedValue(ok({ active: [challengeView()], upcoming: [upcomingView()], past: [pastView()] }))
        renderPage()
        await screen.findByRole("heading", { name: "Active" })
        expect(headings()).toEqual(["Active", "Upcoming", "Past"])
    })

    it("nothing at all: the empty sentence", async () => {
        mocks.get.mockResolvedValue(ok({ active: [], upcoming: [], past: [] }))
        renderPage()
        expect(await screen.findByText(EMPTY_CHALLENGES)).toBeTruthy()
        expect(EMPTY_CHALLENGES).toBe("New challenges are on their way. Check back soon.")
        expect(headings()).toEqual([])
    })

    it("shows skeleton cards while loading", () => {
        mocks.get.mockReturnValue(new Promise(() => {}))
        renderPage()
        expect(screen.getAllByTestId("challenge-skeleton")).toHaveLength(3)
    })

    it("a failed load offers Try again, which reads again", async () => {
        mocks.get.mockRejectedValueOnce({ response: { status: 500, data: {} } })
        renderPage()

        expect(await screen.findByText("Couldn't load challenges.")).toBeTruthy()
        mocks.get.mockResolvedValue(ok({ active: [challengeView()], upcoming: [], past: [] }))
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(await screen.findByRole("heading", { name: "Active" })).toBeTruthy()
    })

    it("an inline Join reads the list again", async () => {
        mocks.get.mockResolvedValue(ok({ active: [challengeView()], upcoming: [], past: [] }))
        mocks.post.mockResolvedValue(ok({ challenge: joinedView(), new_badges: [] }))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Join January Kickoff" }))
        await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
        await waitFor(() => expect(mocks.get.mock.calls.filter(([url]) => url === "/badges/challenges").length).toBe(2))
    })
})
