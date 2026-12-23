// @vitest-environment jsdom
/**
 * One challenge on /challenges. What this pins: the reward badge as a medal
 * (not earned and ringless while open, the progress ring while joined, gold
 * once completed) or, with no badge, the challenge's icon on a fallback
 * circle; the name linking to the challenge with the time chip beside it
 * ("12 days left" running, red on the last two days, "Starts in 5 days",
 * "Ended"); the dates; players with separators; joined → the bar and
 * "6 / 12 sessions" (the singular unit at a target of 1), no Join; completed →
 * a "Completed" chip with a check, no bar; not joined → an inline Join that is
 * never inside the link and joins as the person; over → no Join.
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
const chip = () => card().querySelector<HTMLElement>("[data-tone]")!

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
        expect(card().querySelector("[class*='doneChip'] [data-icon='mdi:check']")).toBeTruthy()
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

describe("ChallengeCard medal", () => {
    it("open: the reward badge, not earned, with no ring", () => {
        renderCard(challengeView())

        const medal = screen.getByRole("img", { name: "January Kickoff, not earned yet, 0%" })
        expect(medal.getAttribute("data-tier")).toBe("none")
        expect(medal.querySelector("[data-icon='mdi:run-fast']")).toBeTruthy()
        expect(medal.querySelector("[data-testid='badge-arc']")).toBeNull()
    })

    it("joined: the progress round the ring", () => {
        renderCard(joinedView())

        const medal = screen.getByRole("img", { name: "January Kickoff, not earned yet, 50%" })
        expect(medal.getAttribute("data-tier")).toBe("none")
        expect(medal.querySelector("[data-testid='badge-arc']")).toBeTruthy()
    })

    it("completed: earned at its tier, and gold when the payload names none", () => {
        renderCard(completedView())
        expect(screen.getByRole("img", { name: /January Kickoff, Gold/ }).getAttribute("data-tier")).toBe("gold")
        cleanup()

        renderCard(completedView({ badge: { key: "challenge_x", name: "January Kickoff", icon: "mdi:run-fast", tier: "" } }))
        expect(screen.getByRole("img", { name: /January Kickoff, Gold/ }).getAttribute("data-tier")).toBe("gold")
    })

    it("no badge: the challenge's own icon on the fallback circle, hidden from screen readers", () => {
        renderCard(challengeView({ badge: null, icon: "mdi:soccer" }))

        expect(screen.queryByRole("img")).toBeNull()
        const fallback = card().querySelector<HTMLElement>("[data-medal='fallback']")!
        expect(fallback.getAttribute("aria-hidden")).toBe("true")
        expect(fallback.style.width).toBe("64px")
        expect(fallback.querySelector("[data-icon='mdi:soccer']")).toBeTruthy()
    })

    it("no badge and no icon: the challenges' default icon", () => {
        renderCard(challengeView({ badge: null, icon: "" }))
        const icon = card().querySelector("[data-medal='fallback'] [data-icon]")
        expect(icon?.getAttribute("data-icon")).toBeTruthy()
    })
})

describe("ChallengeCard time chip", () => {
    it("sits beside the name, after it in reading order", () => {
        renderCard(challengeView())

        const head = screen.getByRole("heading", { name: "January Kickoff" }).parentElement!
        expect(head.contains(chip())).toBe(true)
        expect(head.textContent).toBe("January Kickoff12 days left")
        // The dates line no longer repeats the time.
        expect(card().querySelector("[class*='meta']")?.textContent).toMatch(/^1–31 Jan( 2027)?$/)
    })

    it.each([
        ["12 days left", { days_left: 12 }, "running"],
        ["3 days left", { days_left: 3 }, "running"],
        ["2 days left", { days_left: 2 }, "urgent"],
        ["1 day left", { days_left: 1 }, "urgent"],
        ["Last day", { days_left: 0 }, "urgent"],
    ] as const)("%s reads %s", (words, over, tone) => {
        renderCard(challengeView(over))
        expect(chip().textContent).toBe(words)
        expect(chip().getAttribute("data-tone")).toBe(tone)
        expect(chip().getAttribute("data-surface")).toBe("theme")
    })

    it("upcoming and ended", () => {
        renderCard(upcomingView({ starts_in_days: 1 }))
        expect(chip().textContent).toBe("Starts tomorrow")
        expect(chip().getAttribute("data-tone")).toBe("upcoming")
        cleanup()

        renderCard(pastView())
        expect(chip().textContent).toBe("Ended")
        expect(chip().getAttribute("data-tone")).toBe("ended")
    })

    it("the card says where the player stands, for the joined-and-running edge", () => {
        renderCard(joinedView())
        expect(card().getAttribute("data-status")).toBe("joined")
        expect(card().getAttribute("data-phase")).toBe("active")
        cleanup()

        renderCard(pastView())
        expect(card().getAttribute("data-status")).toBe("joined")
        expect(card().getAttribute("data-phase")).toBe("past")
    })
})
