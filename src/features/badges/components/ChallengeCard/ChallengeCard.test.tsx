// @vitest-environment jsdom
/**
 * One challenge on /challenges. What this pins: the icon on its disc, the
 * name linking to the challenge, "1–31 Jan · 12 days left", players with
 * separators; joined → the bar and "6 / 12 sessions" (the singular unit at a
 * target of 1), no Join; completed → a check and "Completed", no bar; not
 * joined → an inline Join that is never inside the link and joins as the
 * person; upcoming → "Starts in 5 days" with Join; over → "Ended", no Join.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { challengeView, completedView, joinedView, pastView, upcomingView } from "../../__fixtures__/challenges"
import type { ChallengeView } from "../../types"
import ChallengeCard from "./ChallengeCard"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post } }))
vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("@/shared/components/ui", () => ({
    Button: ({
        children,
        onClick,
        loading,
        "aria-label": label,
    }: {
        children: ReactNode
        onClick?: () => void
        loading?: boolean
        "aria-label"?: string
    }) => (
        <button type="button" onClick={onClick} disabled={loading} aria-label={label}>
            {children}
        </button>
    ),
}))

const ok = (data: unknown) => ({ data: { data } })

const renderCard = (challenge: ChallengeView) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
            <ChallengeCard challenge={challenge} />
        </QueryClientProvider>,
    )

const card = () => screen.getByRole("article")

beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.toast.mockReset()
})

afterEach(cleanup)

describe("ChallengeCard", () => {
    it("not joined: icon, name link, dates, time line, players and Join", () => {
        renderCard(challengeView())

        expect(card().querySelector("[data-icon='mdi:run-fast']")).toBeTruthy()
        const link = screen.getByRole("link", { name: "January Kickoff" })
        expect(link.getAttribute("href")).toBe("/challenges/january-kickoff")
        expect(card().textContent).toContain("1–31 Jan")
        expect(card().textContent).toContain("12 days left")
        expect(card().textContent).toContain("1,250 players")
        expect(screen.queryByRole("progressbar")).toBeNull()

        const join = screen.getByRole("button", { name: "Join January Kickoff" })
        expect(join.textContent).toBe("Join")
        expect(join.closest("a")).toBeNull()
    })

    it("Join joins as the person", async () => {
        mocks.post.mockResolvedValue(ok({ challenge: joinedView(), new_badges: [] }))
        mocks.get.mockResolvedValue(ok({ active: [], upcoming: [], past: [] }))
        renderCard(challengeView())

        fireEvent.click(screen.getByRole("button", { name: "Join January Kickoff" }))
        await waitFor(() =>
            expect(mocks.post).toHaveBeenCalledWith(
                "/badges/challenges/january-kickoff/join",
                {},
                { actor: { type: "user" }, timeout: 30_000 },
            ),
        )
    })

    it("joined: the bar and the progress line, no Join", () => {
        renderCard(joinedView())

        const bar = screen.getByRole("progressbar", { name: "6 / 12 sessions" })
        expect(bar.getAttribute("aria-valuenow")).toBe("50")
        expect(within(card()).getByText("6 / 12 sessions")).toBeTruthy()
        expect(screen.queryByRole("button")).toBeNull()
        expect(card().textContent).toContain("1,251 players")
    })

    it("uses the singular unit when the target is 1", () => {
        renderCard(joinedView({ value: 0, target: 1, unit: "matches", unit_singular: "match" }))
        expect(within(card()).getByText("0 / 1 match")).toBeTruthy()
    })

    it("completed: a check and Completed, no bar, no Join", () => {
        renderCard(completedView())

        expect(within(card()).getByText("Completed")).toBeTruthy()
        expect(card().querySelector("[data-icon='mdi:check-circle']")).toBeTruthy()
        expect(screen.queryByRole("progressbar")).toBeNull()
        expect(screen.queryByRole("button")).toBeNull()
    })

    it("upcoming: Starts in 5 days, and Join", () => {
        renderCard(upcomingView())
        expect(card().textContent).toContain("1–28 Feb")
        expect(card().textContent).toContain("Starts in 5 days")
        expect(card().textContent).toContain("0 players")
        expect(screen.getByRole("button", { name: "Join February Feet" })).toBeTruthy()
    })

    it("over: Ended, and no Join", () => {
        renderCard(pastView({ joined: false, joined_at: null, value: null }))
        expect(card().textContent).toContain("Ended")
        expect(screen.queryByRole("button")).toBeNull()
    })
})
