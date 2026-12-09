// @vitest-environment jsdom
/**
 * /training, the training home. What this pins: loading and a failed load,
 * the setup card until onboarded (Skip sends only `onboarded: true`), settings
 * are read only once onboarded, "New" routine: the Pro limit opens the upgrade
 * sheet, the hard ceiling toasts, otherwise it goes to the builder; the routine
 * count, the empty sentences, Recent capped at three in the player's units,
 * and "today" counted in the training zone, not the phone's. The Badges card
 * after the week card: up to four earned medals, "{earned} of {total}", the
 * closest next tier (highest progress still below 1), a skeleton while it
 * loads, and nothing at all when the read fails. Programs: the "Your program"
 * card while following one (and then no rail), else the Programs rail with
 * See all, and nothing at all when there are none. The Challenge card from the
 * home payload, between the week and badges cards: joined (bar, progress,
 * days left), completed ("Completed" and the medal), the promo (a one-line
 * description and Join); "See all challenges"; nothing when it is null.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { completedView, joinedView, challengeView } from "@/features/badges/__fixtures__/challenges"
import { myBadgesSchema } from "@/features/badges/types"
import { catalogSchema, homeSchema, settingsSchema } from "../../types"
import TrainingHome from "./TrainingHome"

const mocks = vi.hoisted(() => ({
    home: vi.fn(),
    catalog: vi.fn(),
    settings: vi.fn(),
    mutate: vi.fn(),
    push: vi.fn(),
    toast: vi.fn(),
    upgrade: vi.fn(),
    badges: vi.fn(),
    join: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: mocks.push, replace: vi.fn(), back: vi.fn() }),
    usePathname: () => "/training",
}))
vi.mock("@/shared/components/ui", () => ({
    BackHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
    Button: ({ children, onClick, href }: { children: ReactNode; onClick?: () => void; href?: string }) =>
        href ? (
            <a href={href}>{children}</a>
        ) : (
            <button type="button" onClick={onClick}>
                {children}
            </button>
        ),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("../../hooks/useTraining", () => ({
    useTrainingHome: () => mocks.home(),
    useTrainingCatalog: () => mocks.catalog(),
    useTrainingSettings: (options: unknown) => mocks.settings(options),
    useUpdateTrainingSettings: () => ({ mutate: mocks.mutate, isPending: false }),
}))
vi.mock("@/features/badges/hooks/useBadges", () => ({ useMyBadges: () => mocks.badges() }))
vi.mock("@/features/badges/hooks/useChallenges", () => ({
    useJoinChallenge: () => ({ mutate: mocks.join, isPending: false }),
}))
vi.mock("../../hooks/useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("../WeekStreakCard/WeekStreakCard", () => ({
    default: ({ today }: { today: string }) => <div data-testid="week" data-today={today} />,
}))
vi.mock("../RoutineCard/RoutineCard", () => ({
    default: ({ routine, variant }: { routine: { name: string }; variant?: string }) => (
        <div data-testid={variant === "rail" ? "suggested" : "mine"}>{routine.name}</div>
    ),
}))
vi.mock("../ProgramCard/ProgramHomeCard", () => ({
    default: ({ program }: { program: { name: string } }) => <section data-testid="program-home">{program.name}</section>,
}))
vi.mock("../ProgramCard/ProgramCard", () => ({
    default: ({ program, variant }: { program: { name: string }; variant?: string }) => (
        <div data-testid="program-card" data-variant={variant}>
            {program.name}
        </div>
    ),
    ProgramBar: ({ value, label }: { value: number; label: string }) => (
        <span role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} />
    ),
}))
vi.mock("../SessionRow/SessionRow", () => ({
    default: ({ session, units }: { session: { name: string }; units: { units_weight: string } }) => (
        <div data-testid="recent" data-weight={units.units_weight}>
            {session.name}
        </div>
    ),
}))

const streak = { week: { start: "2026-11-30", days: [] } }
const routine = (id: string, name: string) => ({ id, name })
const session = (id: string) => ({
    id,
    name: `Session ${id}`,
    local_date: "2026-12-05",
    started_at: "2026-12-05T10:00:00Z",
})

const home = (overrides: Record<string, unknown> = {}) =>
    homeSchema.parse({ onboarded: true, streak, recent: [], mine: [], suggested: [], ...overrides })

const catalogWith = (routines: Record<string, unknown>) =>
    catalogSchema.parse({ limits: { routines, history_days: null }, pro: {} })

const setup = ({
    homeData = home(),
    routines = { limit: 3, used: 1, ceiling: 200 },
    settings,
}: {
    homeData?: ReturnType<typeof home>
    routines?: Record<string, unknown>
    settings?: Record<string, unknown>
} = {}) => {
    mocks.home.mockReturnValue({ data: homeData, error: null, refetch: vi.fn() })
    mocks.catalog.mockReturnValue({ data: catalogWith(routines) })
    mocks.settings.mockReturnValue({ data: settings ? settingsSchema.parse(settings) : undefined })
    return render(<TrainingHome />)
}

beforeEach(() => {
    for (const mock of [mocks.home, mocks.catalog, mocks.settings, mocks.mutate, mocks.push, mocks.toast, mocks.upgrade, mocks.badges, mocks.join]) {
        mock.mockReset()
    }
    mocks.badges.mockReturnValue({ data: undefined, isError: false })
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe("loading and errors", () => {
    it("shows a busy skeleton while the home loads", () => {
        mocks.home.mockReturnValue({ data: undefined, error: null, refetch: vi.fn() })
        mocks.catalog.mockReturnValue({ data: undefined })
        mocks.settings.mockReturnValue({ data: undefined })
        const { container } = render(<TrainingHome />)
        expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
        expect(screen.queryByText("My routines")).toBeNull()
    })

    it("a failed load offers a retry", () => {
        const refetch = vi.fn()
        mocks.home.mockReturnValue({ data: undefined, error: new Error("x"), refetch })
        mocks.catalog.mockReturnValue({ data: undefined })
        mocks.settings.mockReturnValue({ data: undefined })
        render(<TrainingHome />)
        expect(screen.getByText("Couldn't load your training.")).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Try again" }))
        expect(refetch).toHaveBeenCalledTimes(1)
    })
})

describe("setup", () => {
    it("not onboarded: the setup card, Skip sends only onboarded, settings are not read", () => {
        setup({ homeData: home({ onboarded: false }) })
        expect(screen.getByText("Set up your training")).toBeTruthy()
        expect(screen.getByRole("link", { name: "Set up" }).getAttribute("href")).toBe("/training/setup")
        fireEvent.click(screen.getByRole("button", { name: "Skip" }))
        expect(mocks.mutate).toHaveBeenCalledWith({ onboarded: true })
        expect(mocks.settings).toHaveBeenCalledWith({ enabled: false })
    })

    it("onboarded: no setup card, settings are read", () => {
        setup()
        expect(screen.queryByText("Set up your training")).toBeNull()
        expect(mocks.settings).toHaveBeenCalledWith({ enabled: true })
    })
})

describe("New routine", () => {
    it("at the free limit opens the upgrade sheet", () => {
        setup({ routines: { limit: 3, used: 3, ceiling: 200 } })
        fireEvent.click(screen.getByRole("button", { name: "New" }))
        expect(mocks.upgrade).toHaveBeenCalledWith("routines")
        expect(mocks.push).not.toHaveBeenCalled()
    })

    it("at the hard ceiling says so", () => {
        setup({ routines: { limit: null, used: 200, ceiling: 200 } })
        fireEvent.click(screen.getByRole("button", { name: "New" }))
        expect(mocks.toast).toHaveBeenCalledWith({ title: "You can have up to 200 routines.", variant: "info" })
        expect(mocks.upgrade).not.toHaveBeenCalled()
        expect(mocks.push).not.toHaveBeenCalled()
    })

    it("otherwise opens the builder", () => {
        setup({ routines: { limit: 3, used: 2, ceiling: 200 } })
        fireEvent.click(screen.getByRole("button", { name: "New" }))
        expect(mocks.push).toHaveBeenCalledWith("/training/routines/new")
    })

    it("shows '{used} of {limit}', or just the count without a limit", () => {
        setup({ routines: { limit: 3, used: 1, ceiling: 200 } })
        expect(screen.getByText("1 of 3")).toBeTruthy()
        cleanup()
        setup({ routines: { limit: null, used: 7, ceiling: 200 } })
        expect(screen.getByText("7")).toBeTruthy()
    })
})

describe("lists", () => {
    it("empty: the routine and recent sentences, no Goatza rail, no See all", () => {
        setup()
        expect(screen.getByText("No routines yet. Build one from the library, or save a Goatza routine.")).toBeTruthy()
        expect(screen.getByText("Your sessions will show here.")).toBeTruthy()
        expect(screen.queryByText("Goatza routines")).toBeNull()
        expect(screen.queryByRole("link", { name: "See all" })).toBeNull()
    })

    it("mine, suggested and recent (capped at three, in the player's units)", () => {
        setup({
            homeData: home({
                mine: [routine("r1", "Mine 1")],
                suggested: [routine("g1", "Goatza 1"), routine("g2", "Goatza 2")],
                recent: ["1", "2", "3", "4"].map(session),
            }),
            settings: { units_weight: "lb" },
        })
        expect(screen.getAllByTestId("mine").map((el) => el.textContent)).toEqual(["Mine 1"])
        expect(screen.getByText("Goatza routines")).toBeTruthy()
        expect(screen.getAllByTestId("suggested")).toHaveLength(2)
        const recent = screen.getAllByTestId("recent")
        expect(recent.map((el) => el.textContent)).toEqual(["Session 1", "Session 2", "Session 3"])
        expect(recent[0].getAttribute("data-weight")).toBe("lb")
        expect(screen.getByRole("link", { name: "See all" }).getAttribute("href")).toBe("/training/history")
    })

    it("renders the outbox and start slots", () => {
        mocks.home.mockReturnValue({ data: home(), error: null, refetch: vi.fn() })
        mocks.catalog.mockReturnValue({ data: undefined })
        mocks.settings.mockReturnValue({ data: undefined })
        render(<TrainingHome outboxSlot={<p>2 waiting</p>} startSlot={<p>Start here</p>} />)
        expect(screen.getByText("2 waiting")).toBeTruthy()
        expect(screen.getByText("Start here")).toBeTruthy()
    })
})

describe("today", () => {
    it("is counted in the training zone", () => {
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-12-06T19:00:00Z"))
        setup({ settings: { timezone: "Asia/Kolkata" } })
        const weeks = screen.getAllByTestId("week")
        expect(weeks.length).toBeGreaterThan(0)
        expect(weeks.every((el) => el.getAttribute("data-today") === "2026-12-07")).toBe(true)
    })
})

describe("the badges card", () => {
    const view = (key: string, tier: string | null, progress: number, value: number, next: { tier: string; threshold: number } | null) => ({
        key,
        name: key.charAt(0).toUpperCase() + key.slice(1),
        icon: "mdi:run",
        area: "training",
        unit: "sessions",
        unit_singular: "session",
        tiers: [],
        tier,
        value,
        next,
        progress,
        new: false,
    })

    const badges = myBadgesSchema.parse({
        show_on_profile: true,
        earned: 5,
        total: 7,
        areas: [{ key: "training", label: "Training" }],
        badges: [
            view("committed", "bronze", 0.84, 42, { tier: "silver", threshold: 50 }),
            view("minutes", "gold", 1, 12500, null),
            view("streak", "silver", 0.9, 45, { tier: "gold", threshold: 50 }),
            view("early", null, 0.3, 3, { tier: "bronze", threshold: 10 }),
            view("bests", "bronze", 0.2, 2, { tier: "silver", threshold: 10 }),
            view("matches", "silver", 0.5, 25, { tier: "gold", threshold: 50 }),
            view("touches", "bronze", 0.1, 1, { tier: "silver", threshold: 10 }),
        ],
    })

    const cards = () => screen.queryAllByRole("link", { name: /^Badges/ })

    it("follows the week card and opens /badges", () => {
        mocks.badges.mockReturnValue({ data: badges, isError: false })
        setup()

        // Inline under the week on a phone, in the rail beside it on desktop.
        expect(cards()).toHaveLength(2)
        for (const card of cards()) expect(card.getAttribute("href")).toBe("/badges")
        const week = screen.getAllByTestId("week")[0]
        expect(week.compareDocumentPosition(cards()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(cards()[0].textContent).toContain("5 of 7")
    })

    it("shows four earned medals, best tier first", () => {
        mocks.badges.mockReturnValue({ data: badges, isError: false })
        setup()

        const medals = cards()[0].querySelectorAll("[data-tier]")
        expect(Array.from(medals, (medal) => medal.getAttribute("aria-label"))).toEqual([
            "Minutes, Gold",
            "Streak, Silver",
            "Matches, Silver",
            "Committed, Bronze",
        ])
    })

    it("names the closest next tier: the highest progress still below 1", () => {
        mocks.badges.mockReturnValue({ data: badges, isError: false })
        setup()
        expect(cards()[0].textContent).toContain("Next: Streak · Gold, 45 / 50 sessions")
    })

    it("shows a skeleton while it loads", () => {
        setup()
        expect(screen.getAllByTestId("badges-home-skeleton").length).toBeGreaterThan(0)
        expect(cards()).toHaveLength(0)
    })

    it("is hidden when the read fails, and the home carries on", () => {
        mocks.badges.mockReturnValue({ data: undefined, isError: true })
        setup()
        expect(cards()).toHaveLength(0)
        expect(screen.queryByTestId("badges-home-skeleton")).toBeNull()
        expect(screen.getByText("My routines")).toBeTruthy()
    })
})

describe("the challenge card", () => {
    const cards = () => screen.queryAllByRole("region", { name: "Challenge" })

    it("joined: between the week and badges cards, with the bar, progress and days left", () => {
        mocks.badges.mockReturnValue({
            data: myBadgesSchema.parse({ show_on_profile: true, earned: 0, total: 0, areas: [], badges: [] }),
            isError: false,
        })
        setup({ homeData: home({ challenge: joinedView() }) })

        // Inline under the week on a phone, in the rail on desktop.
        expect(cards()).toHaveLength(2)
        const card = cards()[0]
        const week = screen.getAllByTestId("week")[0]
        const badges = screen.getAllByRole("link", { name: /^Badges/ })[0]
        expect(week.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(card.compareDocumentPosition(badges) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

        expect(card.querySelector("a[href='/challenges/january-kickoff']")?.textContent).toBe("January Kickoff")
        expect(card.textContent).toContain("12 days left")
        expect(card.textContent).toContain("6 / 12 sessions")
        expect(card.querySelector("[role=progressbar]")?.getAttribute("aria-valuenow")).toBe("50")
        expect(card.textContent).not.toContain("Join")
        expect(card.querySelector("a[href='/challenges']")?.textContent).toBe("See all challenges")
    })

    it("completed: Completed and the earned medal, no bar", () => {
        setup({ homeData: home({ challenge: completedView() }) })
        const card = cards()[0]
        expect(card.textContent).toContain("Completed")
        expect(card.querySelector("[data-tier]")?.getAttribute("aria-label")).toBe("January Kickoff, Gold")
        expect(card.querySelector("[role=progressbar]")).toBeNull()
    })

    it("the promo: its description and an inline Join", () => {
        setup({ homeData: home({ challenge: challengeView() }) })
        const card = cards()[0]
        expect(card.textContent).toContain("Train 12 times in January.")
        expect(card.querySelector("[role=progressbar]")).toBeNull()
        const join = Array.from(card.querySelectorAll("button")).find((button) => button.textContent === "Join")!
        fireEvent.click(join)
        expect(mocks.join).toHaveBeenCalledWith("january-kickoff")
    })

    it("nothing when there is none, and the home carries on", () => {
        setup({ homeData: home({ challenge: null }) })
        expect(cards()).toHaveLength(0)
        expect(screen.queryByText("See all challenges")).toBeNull()
        expect(screen.getByText("My routines")).toBeTruthy()
    })
})

describe("programs", () => {
    const summary = {
        program_id: "p-1",
        name: "First touch",
        status: "active",
        done_days: 2,
        total_days: 12,
        progress: 0.17,
        current_day: { id: "d-3", week: 1, order: 3, title: "Ball work" },
        routine: { id: "r-1", name: "Ball mastery 1", estimated_minutes: 20, exercises_count: 5 },
    }
    const item = (id: string, name: string) => ({ id, name, weeks_count: 4, days_count: 12 })

    it("following one: the Your program card, and no Programs rail", () => {
        setup({ homeData: home({ program: summary, programs_suggested: [item("p-2", "Weak foot")] }) })
        expect(screen.getByTestId("program-home").textContent).toBe("First touch")
        expect(screen.queryByText("Programs")).toBeNull()
        expect(screen.queryByTestId("program-card")).toBeNull()
    })

    it("not following one: the Programs rail and See all", () => {
        setup({ homeData: home({ programs_suggested: [item("p-1", "First touch"), item("p-2", "Weak foot")] }) })
        expect(screen.queryByTestId("program-home")).toBeNull()
        expect(screen.getByRole("heading", { name: "Programs" })).toBeTruthy()
        const cards = screen.getAllByTestId("program-card")
        expect(cards.map((card) => card.textContent)).toEqual(["First touch", "Weak foot"])
        expect(cards.every((card) => card.getAttribute("data-variant") === "rail")).toBe(true)
        expect(screen.getByRole("link", { name: "See all" }).getAttribute("href")).toBe("/training/programs")
    })

    it("no programs at all: nothing about them", () => {
        setup()
        expect(screen.queryByTestId("program-home")).toBeNull()
        expect(screen.queryByRole("heading", { name: "Programs" })).toBeNull()
        expect(screen.queryByTestId("program-card")).toBeNull()
    })
})
