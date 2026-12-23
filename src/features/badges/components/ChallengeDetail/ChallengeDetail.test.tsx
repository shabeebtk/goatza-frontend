// @vitest-environment jsdom
/**
 * /challenges/[slug]. What this pins: the read is made as the person; the
 * hero is the pitch artwork (seeded by the challenge, hidden from screen
 * readers) under the large medal, the name, the dark time chip, the dates and
 * "1,250 players in", with the description BELOW the hero; not joined → the
 * reward as an unearned medal ("Earn the … badge") and "Join challenge",
 * which joins and turns the page into the joined state; joined → the bar,
 * "6 / 12 sessions", "Joined 3 Jan 2027" and a quiet "Leave challenge" that
 * asks first ("Leave {name}? Your sessions still count…") and then leaves;
 * completed → "Completed 20 Jan 2027" with the earned gold medal and no
 * leave; a join that completed it → the BadgesEarnedCard in place, marked
 * seen; over → neither Join nor Leave; the one 404 → "This challenge isn't
 * available." with a link to /challenges; a failed read offers Try again.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { challengeView, completedView, joinedView, kickoffNewBadge, pastView } from "../../__fixtures__/challenges"
import ChallengeDetail, { CHALLENGE_NOT_FOUND } from "./ChallengeDetail"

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
    BackHeader: ({ title, fallback }: { title: string; fallback: string }) => <header data-fallback={fallback}>{title}</header>,
    Button: ({ children, onClick, loading }: { children: ReactNode; onClick?: () => void; loading?: boolean }) => (
        <button type="button" onClick={onClick} disabled={loading}>
            {children}
        </button>
    ),
}))
vi.mock("@/shared/components/ui/ConfirmDialog/ConfirmDialog", () => ({
    default: ({
        open,
        title,
        message,
        confirmLabel,
        cancelLabel,
        onConfirm,
        onCancel,
    }: {
        open: boolean
        title: string
        message: string
        confirmLabel: string
        cancelLabel: string
        onConfirm: () => void
        onCancel: () => void
    }) =>
        open ? (
            <div role="alertdialog" aria-label={title}>
                <p>{message}</p>
                <button type="button" onClick={onConfirm}>
                    {confirmLabel}
                </button>
                <button type="button" onClick={onCancel}>
                    {cancelLabel}
                </button>
            </div>
        ) : null,
}))

const ok = (data: unknown) => ({ data: { data } })
const AS_PERSON = { actor: { type: "user" } }
const WRITE = { actor: { type: "user" }, timeout: 30_000 }

const renderPage = (slug = "january-kickoff") =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
            <ChallengeDetail slug={slug} />
        </QueryClientProvider>,
    )

const reward = () => screen.queryByRole("region", { name: "Reward" })
const progress = () => screen.queryByRole("region", { name: "Your progress" })

beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.toast.mockReset()
})

afterEach(cleanup)

describe("not joined", () => {
    it("shows the challenge, the reward unearned, and Join challenge", async () => {
        mocks.get.mockResolvedValue(ok(challengeView()))
        renderPage()

        const name = await screen.findByRole("heading", { level: 1, name: "January Kickoff" })
        expect(mocks.get).toHaveBeenCalledWith("/badges/challenges/january-kickoff", AS_PERSON)
        const hero = name.closest("section")!
        expect(hero.querySelector("[data-icon='mdi:run-fast']")).toBeTruthy()
        expect(hero.textContent).toContain("1–31 Jan")
        expect(hero.textContent).toContain("12 days left")
        expect(hero.textContent).toContain("1,250 players in")
        // What it asks reads below the hero now, on the page's own ground.
        expect(hero.textContent).not.toContain("Train 12 times in January.")
        expect(hero.nextElementSibling?.textContent).toBe("Train 12 times in January.")

        expect(within(reward()!).getByText("Earn the January Kickoff badge")).toBeTruthy()
        expect(within(reward()!).getByRole("img").getAttribute("aria-label")).toBe("January Kickoff, not earned yet, 0%")

        expect(progress()).toBeNull()
        expect(screen.getByRole("button", { name: "Join challenge" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Leave challenge" })).toBeNull()
        expect(screen.getByText("Challenge").getAttribute("data-fallback")).toBe("/challenges")
    })

    it("Join challenge joins, and the page shows the player in it", async () => {
        mocks.get.mockResolvedValueOnce(ok(challengeView())).mockResolvedValue(ok(joinedView()))
        mocks.post.mockResolvedValue(ok({ challenge: joinedView(), new_badges: [] }))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Join challenge" }))
        await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/badges/challenges/january-kickoff/join", {}, WRITE))

        expect(await screen.findByText("Joined 3 Jan 2027")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Join challenge" })).toBeNull()
        expect(screen.getByRole("button", { name: "Leave challenge" })).toBeTruthy()
        expect(mocks.toast).not.toHaveBeenCalled()
    })

    it("a join that completed it shows the badge card in the reward's place, marked seen", async () => {
        mocks.get.mockResolvedValueOnce(ok(challengeView())).mockResolvedValue(ok(completedView()))
        mocks.post.mockImplementation((url: string) =>
            url.endsWith("/join")
                ? Promise.resolve(ok({ challenge: completedView(), new_badges: [kickoffNewBadge] }))
                : Promise.resolve(ok({ seen: 1 })),
        )
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Join challenge" }))

        const card = await screen.findByRole("region", { name: "Badge earned" })
        expect(card.textContent).toContain("January Kickoff · Gold")
        expect(reward()).toBeNull()
        await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/badges/seen", { keys: ["challenge_january-kickoff"] }, WRITE))
        // The page shows the card; the hook doesn't toast it too.
        expect(mocks.toast).not.toHaveBeenCalled()
    })
})

describe("the hero", () => {
    const hero = async () => (await screen.findByRole("heading", { level: 1 })).closest("section")!

    it("draws the pitch artwork behind it, seeded by the challenge and hidden from screen readers", async () => {
        mocks.get.mockResolvedValue(ok(challengeView()))
        renderPage()

        const section = await hero()
        expect(screen.getByRole("region", { name: "January Kickoff" })).toBe(section)
        const art = section.querySelector<HTMLElement>("[data-default-art='cover']")!
        expect(art).toBeTruthy()
        expect(art.querySelector("svg")?.closest("[aria-hidden='true']")).toBeTruthy()
        // The words are NOT inside the artwork's hidden layer.
        expect(screen.getByRole("heading", { level: 1 }).closest("[aria-hidden='true']")).toBeNull()
    })

    it("the same challenge always gets the same artwork, another one may not", async () => {
        const look = (el: Element) => {
            const layer = el.querySelector("[data-default-art] [data-glow]")!
            return `${layer.getAttribute("data-glow")}|${layer.getAttribute("data-flip")}`
        }
        mocks.get.mockResolvedValue(ok(challengeView()))
        renderPage()
        const first = look(await hero())
        cleanup()

        mocks.get.mockResolvedValue(ok(challengeView()))
        renderPage()
        expect(look(await hero())).toBe(first)
    })

    it("the large medal: unearned, ringed while joined, gold once done", async () => {
        mocks.get.mockResolvedValue(ok(joinedView()))
        renderPage()

        const medal = within(await hero()).getByRole("img")
        expect(medal.getAttribute("data-size")).toBe("lg")
        expect(medal.getAttribute("aria-label")).toBe("January Kickoff, not earned yet, 50%")
        expect(medal.querySelector("[data-testid='badge-arc']")).toBeTruthy()
        cleanup()

        mocks.get.mockResolvedValue(ok(completedView()))
        renderPage()
        expect(within(await hero()).getByRole("img").getAttribute("data-tier")).toBe("gold")
    })

    it("no badge: the challenge's icon on the large fallback circle", async () => {
        mocks.get.mockResolvedValue(ok(challengeView({ badge: null })))
        renderPage()

        const section = await hero()
        expect(within(section).queryByRole("img")).toBeNull()
        const fallback = section.querySelector<HTMLElement>("[data-medal='fallback']")!
        expect(fallback.style.width).toBe("112px")
        expect(fallback.querySelector("[data-icon='mdi:run-fast']")).toBeTruthy()
        expect(reward()).toBeNull()
    })

    it("the time chip is the dark one, urgent on the last days", async () => {
        mocks.get.mockResolvedValue(ok(challengeView({ days_left: 1 })))
        renderPage()

        const chip = (await hero()).querySelector<HTMLElement>("[data-tone]")!
        expect(chip.textContent).toBe("1 day left")
        expect(chip.getAttribute("data-surface")).toBe("dark")
        expect(chip.getAttribute("data-tone")).toBe("urgent")
    })

    it("no description, no empty line under the hero", async () => {
        mocks.get.mockResolvedValue(ok(pastView()))
        renderPage("december-dash")

        const section = await hero()
        expect(section.textContent).toContain("40 players in")
        expect(section.nextElementSibling?.tagName).not.toBe("P")
    })
})

describe("joined", () => {
    it("shows the bar, the progress line and the day they joined", async () => {
        mocks.get.mockResolvedValue(ok(joinedView()))
        renderPage()

        const section = await screen.findByRole("region", { name: "Your progress" })
        expect(within(section).getByRole("progressbar", { name: "6 / 12 sessions" }).getAttribute("aria-valuenow")).toBe("50")
        expect(within(section).getByText("6 / 12 sessions")).toBeTruthy()
        expect(within(section).getByText("Joined 3 Jan 2027")).toBeTruthy()
        expect(within(reward()!).getByRole("img").getAttribute("aria-label")).toBe("January Kickoff, not earned yet, 50%")
        expect(screen.queryByRole("button", { name: "Join challenge" })).toBeNull()
    })

    it("Leave asks first, then leaves and says so", async () => {
        mocks.get.mockResolvedValueOnce(ok(joinedView())).mockResolvedValue(ok(challengeView()))
        mocks.post.mockResolvedValue(ok({ challenge: challengeView() }))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Leave challenge" }))
        const dialog = screen.getByRole("alertdialog", { name: "Leave January Kickoff?" })
        expect(dialog.textContent).toContain("Your sessions still count if you join again before it ends.")
        expect(mocks.post).not.toHaveBeenCalled()

        fireEvent.click(within(dialog).getByRole("button", { name: "Leave challenge" }))
        await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/badges/challenges/january-kickoff/leave", {}, WRITE))
        await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ title: "You left January Kickoff", variant: "success" }))
        expect(screen.queryByRole("alertdialog")).toBeNull()
        expect(await screen.findByRole("button", { name: "Join challenge" })).toBeTruthy()
    })

    it("cancelling the question leaves nothing", async () => {
        mocks.get.mockResolvedValue(ok(joinedView()))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Leave challenge" }))
        fireEvent.click(screen.getByRole("button", { name: "Stay in" }))
        expect(screen.queryByRole("alertdialog")).toBeNull()
        expect(mocks.post).not.toHaveBeenCalled()
    })
})

describe("completed", () => {
    it("Completed on its date, the earned gold medal, and no leave", async () => {
        mocks.get.mockResolvedValue(ok(completedView()))
        renderPage()

        const section = await screen.findByRole("region", { name: "Your progress" })
        expect(within(section).getByText("Completed 20 Jan 2027")).toBeTruthy()
        expect(within(section).queryByRole("progressbar")).toBeNull()
        expect(within(reward()!).getByRole("img").getAttribute("aria-label")).toBe("January Kickoff, Gold")
        expect(within(reward()!).getByText("You earned the January Kickoff badge")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Leave challenge" })).toBeNull()
        expect(screen.queryByRole("button", { name: "Join challenge" })).toBeNull()
    })
})

describe("over", () => {
    it("a missed one: Ended, the progress, neither Join nor Leave", async () => {
        mocks.get.mockResolvedValue(ok(pastView()))
        renderPage("december-dash")

        await screen.findByRole("heading", { level: 1, name: "December Dash" })
        expect(screen.getByText("Ended")).toBeTruthy()
        expect(within(progress()!).getByText("4 / 8 sessions")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Leave challenge" })).toBeNull()
        expect(screen.queryByRole("button", { name: "Join challenge" })).toBeNull()
    })
})

describe("not available, and errors", () => {
    it("the one 404: This challenge isn't available, with a way to the list", async () => {
        mocks.get.mockRejectedValue({ response: { status: 404, data: {} } })
        renderPage("gone")

        expect(await screen.findByText(CHALLENGE_NOT_FOUND)).toBeTruthy()
        expect(CHALLENGE_NOT_FOUND).toBe("This challenge isn't available.")
        expect(screen.getByRole("link", { name: "See all challenges" }).getAttribute("href")).toBe("/challenges")
    })

    it("a failed read offers Try again", async () => {
        mocks.get.mockRejectedValueOnce({ response: { status: 500, data: {} } }).mockResolvedValue(ok(challengeView()))
        renderPage()

        fireEvent.click(await screen.findByRole("button", { name: "Try again" }))
        expect(await screen.findByRole("heading", { level: 1, name: "January Kickoff" })).toBeTruthy()
    })

    it("shows a skeleton while it loads", () => {
        mocks.get.mockReturnValue(new Promise(() => {}))
        renderPage()
        expect(screen.getByTestId("challenge-detail-skeleton")).toBeTruthy()
    })
})
