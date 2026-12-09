// @vitest-environment jsdom
/**
 * Badges on a profile. What this pins: a visitor sees nothing on the server's
 * 404 (hidden, not a player, a block) and nothing for a player with no
 * badges; otherwise up to six medals and "See all", which lists every one
 * with its tier and date. The owner: an invitation before the first badge, a
 * muted card with "Only you can see this." and "Show on my profile" (an
 * optimistic PATCH) while hidden, the card and "See all" → /badges once shown.
 * The logged-out profile never asks.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { EarnedBadge, UserBadges } from "../../types"
import BadgesSection from "./BadgesSection"

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), toast: vi.fn(), publicProfile: false }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, patch: mocks.patch } }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/features/profile/context/PublicProfileContext", () => ({ usePublicProfile: () => mocks.publicProfile }))
vi.mock("../BadgesSheet/BadgesSheet", () => ({
    default: ({ title, children }: { title: string; children: (close: () => void, go: (href: string) => void) => ReactNode }) => (
        <div role="dialog" aria-label={title}>
            {children(vi.fn(), vi.fn())}
        </div>
    ),
}))

const earned = (index: number, tier = "bronze"): EarnedBadge => ({
    key: `badge-${index}`,
    name: `Badge ${index}`,
    description: "",
    icon: "mdi:medal",
    area: "training",
    tier,
    earned_at: "2026-03-12T10:00:00",
})

const user = (overrides: Partial<UserBadges> = {}): UserBadges => ({
    username: "aravind10",
    is_owner: false,
    shown: true,
    earned: 2,
    badges: [earned(1, "gold"), earned(2)],
    ...overrides,
})

const ok = (data: unknown) => ({ data: { data } })

const renderSection = (isOwn = false) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
            <BadgesSection username="aravind10" isOwn={isOwn} />
        </QueryClientProvider>,
    )

beforeEach(() => {
    mocks.get.mockReset()
    mocks.patch.mockReset()
    mocks.toast.mockReset()
    mocks.publicProfile = false
})

afterEach(cleanup)

describe("a visitor", () => {
    it("sees nothing at all on the server's 404", async () => {
        mocks.get.mockRejectedValue({ response: { status: 404, data: {} } })
        const { container } = renderSection()
        await waitFor(() => expect(mocks.get).toHaveBeenCalledWith("/badges/user/aravind10", { actor: { type: "user" } }))
        await waitFor(() => expect(container.innerHTML).toBe(""))
    })

    it("sees nothing for a player with no badges", async () => {
        mocks.get.mockResolvedValue(ok(user({ earned: 0, badges: [] })))
        const { container } = renderSection()
        await waitFor(() => expect(mocks.get).toHaveBeenCalled())
        expect(container.innerHTML).toBe("")
    })

    it("sees the medals, best first, and no See all when they fit", async () => {
        mocks.get.mockResolvedValue(ok(user()))
        renderSection()

        expect(await screen.findByRole("heading", { name: "Badges · 2" })).toBeTruthy()
        const row = screen.getByRole("list", { name: "Badges earned" })
        expect(within(row).getAllByRole("img").map((medal) => medal.getAttribute("aria-label"))).toEqual([
            "Badge 1, Gold",
            "Badge 2, Bronze",
        ])
        expect(screen.queryByRole("button", { name: "See all" })).toBeNull()
        expect(screen.queryByText("Only you can see this.")).toBeNull()
    })

    it("sees six, then See all lists every one with its tier and date", async () => {
        const all = Array.from({ length: 8 }, (_, index) => earned(index + 1, index < 2 ? "gold" : "silver"))
        mocks.get.mockResolvedValue(ok(user({ earned: 8, badges: all })))
        renderSection()

        const row = await screen.findByRole("list", { name: "Badges earned" })
        expect(within(row).getAllByRole("listitem")).toHaveLength(6)

        fireEvent.click(screen.getByRole("button", { name: "See all" }))
        const sheet = screen.getByRole("dialog", { name: "Badges · 8" })
        const items = within(sheet).getAllByRole("listitem")
        expect(items).toHaveLength(8)
        expect(items[7].textContent).toBe("Badge 8Silver · 12 Mar 2026")
    })

    it("is never asked on the logged-out profile", () => {
        mocks.publicProfile = true
        const { container } = renderSection()
        expect(container.innerHTML).toBe("")
        expect(mocks.get).not.toHaveBeenCalled()
    })
})

describe("the owner", () => {
    it("is invited to earn badges before the first one", async () => {
        mocks.get.mockResolvedValue(ok(user({ is_owner: true, earned: 0, badges: [] })))
        renderSection(true)

        const link = await screen.findByRole("link", { name: "Earn badges as you train." })
        expect(link.getAttribute("href")).toBe("/training")
    })

    it("while hidden: a muted card, Only you can see this, and Show on my profile (optimistic)", async () => {
        mocks.get.mockResolvedValue(ok(user({ is_owner: true, shown: false })))
        let agree: (value: unknown) => void = () => {}
        mocks.patch.mockReturnValue(new Promise((resolve) => (agree = resolve)))
        renderSection(true)

        expect(await screen.findByText("Only you can see this.")).toBeTruthy()
        expect(screen.getByRole("list", { name: "Badges earned" }).parentElement?.hasAttribute("data-muted")).toBe(true)

        fireEvent.click(screen.getByRole("button", { name: "Show on my profile" }))
        await waitFor(() =>
            expect(mocks.patch).toHaveBeenCalledWith("/badges/settings", { show_on_profile: true }, { actor: { type: "user" }, timeout: 30_000 }),
        )
        // The card follows at once, before the server answers.
        await waitFor(() => expect(screen.queryByText("Only you can see this.")).toBeNull())

        mocks.get.mockResolvedValue(ok(user({ is_owner: true, shown: true })))
        agree(ok({ show_on_profile: true }))
        await waitFor(() => expect(screen.queryByText("Only you can see this.")).toBeNull())
    })

    it("while hidden, a refusal puts the card back", async () => {
        mocks.get.mockResolvedValue(ok(user({ is_owner: true, shown: false })))
        mocks.patch.mockRejectedValue({ response: { status: 500, data: {} } })
        renderSection(true)

        fireEvent.click(await screen.findByRole("button", { name: "Show on my profile" }))
        await waitFor(() => expect(mocks.toast).toHaveBeenCalled())
        expect(await screen.findByText("Only you can see this.")).toBeTruthy()
    })

    it("once shown: the card, and See all opens /badges", async () => {
        mocks.get.mockResolvedValue(ok(user({ is_owner: true, shown: true })))
        renderSection(true)

        const link = await screen.findByRole("link", { name: "See all" })
        expect(link.getAttribute("href")).toBe("/badges")
        expect(screen.queryByText("Only you can see this.")).toBeNull()
        expect(screen.getByRole("list", { name: "Badges earned" }).parentElement?.hasAttribute("data-muted")).toBe(false)
    })
})
