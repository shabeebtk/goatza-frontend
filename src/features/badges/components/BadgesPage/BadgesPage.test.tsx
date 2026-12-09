// @vitest-environment jsdom
/**
 * /badges. What this pins: the summary ("{earned} of {total} earned", the
 * three tier counts in words, the first-badge line at zero); the tiles (the
 * progress line with units and separators, "All tiers earned", "Not earned
 * yet"); the "New" tag, kept for the visit while seen is called ONCE with
 * exactly those keys; the sheet's ladder (earned dates vs "to go"); the
 * profile switch, optimistic and rolled back with a toast; loading and a
 * failed load. The "challenges" area (each challenge's badge) renders like
 * the others, with "See challenges" under its heading; no other area has it.
 * The real hooks run against a mocked api client.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { BadgeView, MyBadges } from "../../types"
import BadgesPage, { groupByArea } from "./BadgesPage"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), toast: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post, patch: mocks.patch } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/components/ui", () => ({ BackHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock("../BadgesSheet/BadgesSheet", () => ({
    default: ({ title, children }: { title: string; children: (close: () => void, go: (href: string) => void) => ReactNode }) => (
        <div role="dialog" aria-label={title}>
            {children(vi.fn(), vi.fn())}
        </div>
    ),
}))

const view = (overrides: Partial<BadgeView> = {}): BadgeView => ({
    key: "committed",
    name: "Committed",
    description: "Train week in, week out.",
    icon: "mdi:calendar-check",
    area: "training",
    unit: "sessions",
    unit_singular: "session",
    tiers: [
        { tier: "bronze", threshold: 10, earned_at: "2026-03-12T10:00:00" },
        { tier: "silver", threshold: 50, earned_at: null },
        { tier: "gold", threshold: 200, earned_at: null },
    ],
    tier: "bronze",
    earned_at: "2026-03-12T10:00:00",
    value: 42,
    next: { tier: "silver", threshold: 50 },
    progress: 0.84,
    new: false,
    ...overrides,
})

const BADGES: BadgeView[] = [
    view(),
    view({
        key: "minutes",
        name: "Minutes trained",
        unit: "minutes",
        unit_singular: "minute",
        tier: "gold",
        value: 12500,
        next: null,
        progress: 1,
        new: true,
    }),
    view({
        key: "bests",
        name: "New bests",
        unit: "bests",
        unit_singular: "best",
        tier: null,
        earned_at: null,
        value: 1250,
        next: { tier: "bronze", threshold: 10000 },
        progress: 0.125,
        new: false,
        tiers: [
            { tier: "bronze", threshold: 10000, earned_at: null },
            { tier: "silver", threshold: 20000, earned_at: null },
            { tier: "gold", threshold: 50000, earned_at: null },
        ],
    }),
    view({ key: "streak", name: "Streak", tier: "silver", new: true, next: { tier: "gold", threshold: 200 } }),
]

const me = (overrides: Partial<MyBadges> = {}): MyBadges => ({
    show_on_profile: true,
    earned: 3,
    total: 4,
    areas: [{ key: "training", label: "Training" }],
    badges: BADGES,
    ...overrides,
})

const ok = (data: unknown) => ({ data: { data } })

const renderPage = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
            <BadgesPage />
        </QueryClientProvider>,
    )

beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.patch.mockReset()
    mocks.toast.mockReset()
    mocks.post.mockResolvedValue(ok({ seen: 2 }))
})

afterEach(cleanup)

describe("the summary", () => {
    it("reads earned of total and the three tier counts in words", async () => {
        mocks.get.mockResolvedValue(ok(me()))
        renderPage()

        const summary = await screen.findByRole("region", { name: "Your badges" })
        expect(summary.textContent).toContain("3 of 4 earned")
        expect(within(summary).getByText("1 Gold")).toBeTruthy()
        expect(within(summary).getByText("1 Silver")).toBeTruthy()
        expect(within(summary).getByText("1 Bronze")).toBeTruthy()
        expect(screen.queryByText("Your first badge is one session away.")).toBeNull()
        expect(mocks.get).toHaveBeenCalledWith("/badges/me", { actor: { type: "user" } })
    })

    it("at zero, says the first one is a session away", async () => {
        mocks.get.mockResolvedValue(
            ok(me({ earned: 0, badges: [view({ tier: null, earned_at: null, value: 3, next: { tier: "bronze", threshold: 10 }, progress: 0.3 })] })),
        )
        renderPage()
        expect(await screen.findByText("Your first badge is one session away.")).toBeTruthy()
        expect(screen.getByText("0 Gold")).toBeTruthy()
    })
})

describe("the tiles", () => {
    it("show the tier word or Not earned yet, and the way to the next tier", async () => {
        mocks.get.mockResolvedValue(ok(me()))
        renderPage()

        const tile = (name: string) => screen.getByRole("button", { name: new RegExp(`^(New ?)?${name}`) })
        await screen.findByRole("heading", { name: "Training" })

        expect(tile("Committed").textContent).toContain("Bronze")
        expect(tile("Committed").textContent).toContain("42 / 50 sessions")
        expect(tile("Minutes trained").textContent).toContain("All tiers earned")
        expect(tile("New bests").textContent).toContain("Not earned yet")
        expect(tile("New bests").textContent).toContain("1,250 / 10,000 bests")
    })

    it("group by the server's areas, then any area the list left out", () => {
        const groups = groupByArea({
            areas: [{ key: "training", label: "Training" }],
            badges: [view(), view({ key: "x", area: "matches" })],
        })
        expect(groups.map((group) => [group.label, group.badges.length])).toEqual([
            ["Training", 1],
            ["Matches", 1],
        ])
    })
})

describe("new badges", () => {
    it("carry a New tag for the visit, and are marked seen once, with those keys", async () => {
        mocks.get
            .mockResolvedValueOnce(ok(me()))
            // The read after the mark: the server no longer calls them new.
            .mockResolvedValue(ok(me({ badges: BADGES.map((badge) => ({ ...badge, new: false })) })))
        renderPage()

        await screen.findByRole("heading", { name: "Training" })
        expect(screen.getAllByText("New")).toHaveLength(2)

        await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
        expect(mocks.post).toHaveBeenCalledWith("/badges/seen", { keys: ["minutes", "streak"] }, { actor: { type: "user" }, timeout: 30_000 })

        // The refetch doesn't take the tags away mid-visit, and asks nothing again.
        await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2))
        expect(screen.getAllByText("New")).toHaveLength(2)
        expect(mocks.post).toHaveBeenCalledTimes(1)
    })

    it("marks nothing when nothing is new", async () => {
        mocks.get.mockResolvedValue(ok(me({ badges: BADGES.map((badge) => ({ ...badge, new: false })) })))
        renderPage()
        await screen.findByRole("heading", { name: "Training" })
        expect(screen.queryByText("New")).toBeNull()
        expect(mocks.post).not.toHaveBeenCalled()
    })
})

describe("the sheet", () => {
    it("shows the ladder: earned dates, and how far to go", async () => {
        mocks.get.mockResolvedValue(ok(me()))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: /^Committed/ }))
        const sheet = screen.getByRole("dialog", { name: "Committed" })
        expect(within(sheet).getByText("Train week in, week out.")).toBeTruthy()

        const steps = within(within(sheet).getByRole("list", { name: "Tiers" })).getAllByRole("listitem")
        expect(steps.map((step) => step.textContent)).toEqual([
            "Bronze · 10 sessionsEarned 12 Mar 2026",
            "Silver · 50 sessions8 sessions to go",
            "Gold · 200 sessions158 sessions to go",
        ])
        expect(within(sheet).getByText("42 sessions")).toBeTruthy()
    })
})

describe("the profile switch", () => {
    it("moves at once, and is put back with a toast when the server refuses", async () => {
        mocks.get.mockResolvedValue(ok(me()))
        let refuse: (reason: unknown) => void = () => {}
        mocks.patch.mockReturnValue(new Promise((_, reject) => (refuse = reject)))
        renderPage()

        const toggle = await screen.findByRole("switch", { name: "Show on my profile" })
        expect(toggle.getAttribute("aria-checked")).toBe("true")

        fireEvent.click(toggle)
        await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"))
        await waitFor(() =>
            expect(mocks.patch).toHaveBeenCalledWith("/badges/settings", { show_on_profile: false }, { actor: { type: "user" }, timeout: 30_000 }),
        )

        refuse({ response: { status: 500, data: { message: "Try again later." } } })
        await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"))
        expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save that", variant: "error" }))
    })

    it("stays where it was moved when the server agrees", async () => {
        mocks.get.mockResolvedValueOnce(ok(me())).mockResolvedValue(ok(me({ show_on_profile: false })))
        mocks.patch.mockResolvedValue(ok({ show_on_profile: false }))
        renderPage()

        const toggle = await screen.findByRole("switch", { name: "Show on my profile" })
        fireEvent.click(toggle)
        await waitFor(() => expect(mocks.patch).toHaveBeenCalled())
        await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"))
        expect(mocks.toast).not.toHaveBeenCalled()
    })
})

describe("loading and errors", () => {
    it("shows skeleton tiles while loading", () => {
        mocks.get.mockReturnValue(new Promise(() => {}))
        renderPage()
        expect(screen.getAllByTestId("badge-skeleton").length).toBeGreaterThan(0)
        expect(screen.getByRole("heading", { name: "Badges" })).toBeTruthy()
    })

    it("offers a calm retry when the load fails", async () => {
        mocks.get.mockRejectedValueOnce({ response: { status: 500, data: {} } }).mockResolvedValue(ok(me()))
        renderPage()

        expect(await screen.findByText("Couldn't load your badges.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(await screen.findByRole("region", { name: "Your badges" })).toBeTruthy()
    })
})

describe("the challenges area", () => {
    const challengeBadge = view({
        key: "challenge_january-kickoff",
        name: "January Kickoff",
        description: "Completed January Kickoff",
        icon: "mdi:run-fast",
        area: "challenges",
        unit: "challenge",
        unit_singular: "challenge",
        tiers: [{ tier: "gold", threshold: 1, earned_at: null }],
        tier: null,
        earned_at: null,
        value: 0,
        next: { tier: "gold", threshold: 1 },
        progress: 0,
        new: false,
    })

    it("renders like the others, with See challenges under its heading", async () => {
        mocks.get.mockResolvedValue(
            ok(
                me({
                    areas: [
                        { key: "training", label: "Training" },
                        { key: "challenges", label: "Challenges" },
                    ],
                    badges: [view(), challengeBadge],
                }),
            ),
        )
        renderPage()

        const area = await screen.findByRole("region", { name: "Challenges" })
        const link = within(area).getByRole("link", { name: "See challenges" })
        expect(link.getAttribute("href")).toBe("/challenges")
        const heading = within(area).getByRole("heading", { name: "Challenges" })
        expect(heading.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

        const tile = within(area).getByRole("button", { name: /^January Kickoff/ })
        expect(tile.textContent).toContain("Not earned yet")
        expect(tile.textContent).toContain("0 / 1 challenge")

        const training = screen.getByRole("region", { name: "Training" })
        expect(within(training).queryByRole("link", { name: "See challenges" })).toBeNull()
    })
})
