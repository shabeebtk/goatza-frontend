// @vitest-environment jsdom

/**
 * The share sheet: a locked design opens the plans and changes nothing, the mark
 * can only be turned off where the plan allows it, and the buttons wait for the
 * image that is really asked for. The player card's sheet reads its payload
 * first: a look with nothing to draw it from can't be picked, and says why.
 */

import type { ReactNode } from "react"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { PREVIEW_DEBOUNCE_MS } from "@/features/training/components/TrainingShareSheet/TrainingShareSheet"

import {
    PLAYER_CARD_FREE_DESIGNS,
    makeEmptyPlayerCard,
    makePlayerCard,
} from "../../card/cardTestData"
import { matchCardFileName, matchCardUrl } from "../../card/matchCardImage"
import { PLAYER_DESIGN_HINTS } from "../../card/playerCardOptions"
import type { MatchShareTarget } from "../../store/matchShare.store"
import type { PlayerCardData } from "../../types"
import MatchShareSheet, { LOG_A_MATCH_HREF } from "./MatchShareSheet"

const mocks = vi.hoisted(() => ({
    fetchBlob: vi.fn(),
    upgrade: vi.fn(),
    toast: vi.fn(),
    navigateAway: vi.fn(),
    locked: true,
    playerCard: { data: undefined, isPending: false } as { data?: PlayerCardData; isPending: boolean },
    playerCardArgs: vi.fn(),
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/features/plans/components/ProBadge/ProBadge", () => ({ default: () => <span>Pro</span> }))
vi.mock("../../hooks/useMatchFeatures", () => ({
    useMatchFeatures: () => ({
        of: (key: string) => ({
            locked: mocks.locked,
            message:
                key === "playerCards"
                    ? "Unlock every player card design with Pro."
                    : "Unlock more card designs with Pro.",
        }),
        openUpgrade: mocks.upgrade,
    }),
}))
vi.mock("../../hooks/useMatchDiary", () => ({
    usePlayerCardData: (...args: unknown[]) => {
        mocks.playerCardArgs(...args)
        return mocks.playerCard
    },
}))
vi.mock("@/features/training/components/TrainingSheet/TrainingSheet", () => ({
    default: ({
        title,
        children,
        footer,
    }: {
        title: string
        children: (close: () => void, navigateAway: (href: string) => void) => ReactNode
        footer: (close: () => void, navigateAway: (href: string) => void) => ReactNode
    }) => (
        <div role="dialog" aria-label={title}>
            {children(() => {}, mocks.navigateAway)}
            {footer(() => {}, mocks.navigateAway)}
        </div>
    ),
}))
vi.mock("../../card/matchCardImage", async (original) => ({
    ...(await original<typeof import("../../card/matchCardImage")>()),
    fetchMatchCardBlob: mocks.fetchBlob,
}))

const MATCH: MatchShareTarget = { kind: "match", matchId: "m1", date: "2026-05-09" }
const SEASON: MatchShareTarget = { kind: "season", season: 2026, sportId: "sport-1" }
const PLAYER: MatchShareTarget = { kind: "player", season: 2026 }

const settle = () =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS)
    })
const open = async (target: MatchShareTarget = MATCH) => {
    render(<MatchShareSheet target={target} onClose={() => {}} />)
    await settle()
}
const radio = (name: RegExp) => screen.getByRole("radio", { name })
const saveButton = () => screen.getByRole("button", { name: "Save image" }) as HTMLButtonElement
const lastLook = () => mocks.fetchBlob.mock.lastCall?.[1]
const lastTarget = () => mocks.fetchBlob.mock.lastCall?.[0]
const lastUrl = () => matchCardUrl(lastTarget(), lastLook())
const checked = (name: RegExp) => radio(name).getAttribute("aria-checked") === "true"
/** The words a look is described by. */
const hintOf = (name: RegExp) =>
    document.getElementById(radio(name).getAttribute("aria-describedby") ?? "")?.textContent

beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:card"), revokeObjectURL: vi.fn() })
    mocks.fetchBlob.mockReset().mockImplementation(async () => new Blob(["x"], { type: "image/png" }))
    mocks.upgrade.mockReset()
    mocks.navigateAway.mockReset()
    mocks.playerCardArgs.mockReset()
    mocks.locked = true
    mocks.playerCard = { data: makePlayerCard(), isPending: false }
})
afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe("on Free", () => {
    it("shows every design, and opens the plans for a locked one without changing the card", async () => {
        await open()
        expect(screen.getAllByText("Pro")).toHaveLength(3)
        fireEvent.click(radio(/^Bold/))
        await settle()
        expect(mocks.upgrade).toHaveBeenCalledWith("cards")
        expect(radio(/^Classic/).getAttribute("aria-checked")).toBe("true")
        expect(mocks.fetchBlob).toHaveBeenCalledTimes(1)
    })

    it("says why, and has no switch for the mark", async () => {
        await open()
        expect(screen.getByText("Unlock more card designs with Pro.")).toBeTruthy()
        expect(screen.queryByRole("switch")).toBeNull()
    })
})

describe("on Pro", () => {
    beforeEach(() => {
        mocks.locked = false
    })

    it("changes the design, the shape and the mark", async () => {
        await open()
        expect(lastLook()).toEqual({ design: "classic", format: "story", mark: true })
        fireEvent.click(radio(/^Pitch/))
        fireEvent.click(radio(/^Post/))
        fireEvent.click(screen.getByRole("switch"))
        await settle()
        expect(lastLook()).toEqual({ design: "pitch", format: "post", mark: false })
        // A run of changes is one image.
        expect(mocks.fetchBlob).toHaveBeenCalledTimes(2)
        expect(mocks.upgrade).not.toHaveBeenCalled()
    })
})

it("holds the buttons until there is an image, and when it fails", async () => {
    mocks.fetchBlob.mockRejectedValueOnce(new Error("404"))
    render(<MatchShareSheet target={MATCH} onClose={() => {}} />)
    expect(saveButton().disabled).toBe(true)
    await settle()
    expect(saveButton().disabled).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: /try again/i }))
    await settle()
    expect(saveButton().disabled).toBe(false)
})

it.each([
    [MATCH, "Share this match", "Your match card"],
    [SEASON, "Share your 2026 season", "Your season card"],
    [PLAYER, "Share your player card", "Your player card"],
] as const)("names the sheet after what is shared (%#)", async (target, title, alt) => {
    await open(target)
    expect(screen.getByRole("dialog", { name: title })).toBeTruthy()
    expect(screen.getByAltText(alt)).toBeTruthy()
})

it("builds the card's address and file name", () => {
    const look = { design: "bold", format: "story", mark: true } as const
    expect(matchCardUrl(MATCH, look)).toBe("/card/match/m1?design=bold&format=story")
    expect(matchCardUrl(SEASON, { ...look, mark: false })).toBe(
        "/card/season?design=bold&format=story&mark=0&season=2026&sport_id=sport-1"
    )
    expect(matchCardFileName(MATCH)).toBe("goatza-match-2026-05-09.png")
    expect(matchCardFileName(SEASON)).toBe("goatza-season-2026.png")

    expect(matchCardUrl({ ...PLAYER, sportId: "sport-1", milestone: "badge:b1" }, { ...look, design: "milestone" })).toBe(
        "/card/player?design=milestone&format=story&season=2026&sport_id=sport-1&milestone=badge%3Ab1"
    )
    expect(matchCardFileName(PLAYER, "scout")).toBe("goatza-player-card-2026-scout.png")
    expect(matchCardFileName(PLAYER)).toBe("goatza-player-card-2026-ultimate.png")
})

describe("the player card", () => {
    beforeEach(() => {
        mocks.locked = false
    })

    it("asks for the season's card and opens on Ultimate, in a story", async () => {
        await open({ ...PLAYER, sportId: "sport-1" })
        expect(mocks.playerCardArgs).toHaveBeenLastCalledWith(2026, "sport-1")
        expect(checked(/^Ultimate/)).toBe(true)
        expect(lastLook()).toEqual({ design: "ultimate", format: "story", mark: true })
        expect(lastUrl()).toBe("/card/player?design=ultimate&format=story&season=2026&sport_id=sport-1")
    })

    it("draws nothing until the card's numbers have answered", async () => {
        mocks.playerCard = { data: undefined, isPending: true }
        await open(PLAYER)
        expect(mocks.fetchBlob).not.toHaveBeenCalled()
        expect(saveButton().disabled).toBe(true)
    })

    it("has no switch for the mark, on any plan", async () => {
        await open(PLAYER)
        expect(screen.queryByRole("switch")).toBeNull()
        expect(screen.queryByText(/Made with Goatza/)).toBeNull()
    })

    it("offers the five looks in order", async () => {
        await open(PLAYER)
        const group = screen.getByRole("radiogroup", { name: "Card design" })
        expect(within(group).getAllByRole("radio").map((chip) => chip.textContent)).toEqual([
            "Ultimate",
            "Goatza Black",
            "Milestone",
            "Scout sheet",
            "Retro sticker",
        ])
    })

    describe("with no match yet", () => {
        beforeEach(() => {
            mocks.playerCard = { data: makeEmptyPlayerCard(), isPending: false }
        })

        it("can't make Ultimate or Black, says why, and draws the Scout sheet", async () => {
            await open(PLAYER)
            for (const name of [/^Ultimate/, /^Goatza Black/]) {
                expect(radio(name).getAttribute("aria-disabled")).toBe("true")
                expect(hintOf(name)).toBe(PLAYER_DESIGN_HINTS.matches)
            }
            expect(checked(/^Scout sheet/)).toBe(true)
            expect(lastLook()).toEqual({ design: "scout", format: "story", mark: true })

            fireEvent.click(radio(/^Ultimate/))
            await settle()
            expect(checked(/^Scout sheet/)).toBe(true)
            expect(mocks.fetchBlob).toHaveBeenCalledTimes(1)
            expect(mocks.upgrade).not.toHaveBeenCalled()
        })

        it("leaves for the log sheet from the hint", async () => {
            await open(PLAYER)
            fireEvent.click(screen.getByRole("button", { name: "Log a match" }))
            expect(mocks.navigateAway).toHaveBeenCalledWith(LOG_A_MATCH_HREF)
            expect(LOG_A_MATCH_HREF).toBe("/matches?log=new")
        })

        it("on Free there is nothing to draw, and it says so instead", async () => {
            mocks.locked = true
            mocks.playerCard = {
                data: makeEmptyPlayerCard({ designs: PLAYER_CARD_FREE_DESIGNS }),
                isPending: false,
            }
            await open(PLAYER)
            expect(mocks.fetchBlob).not.toHaveBeenCalled()
            expect(screen.getByText(PLAYER_DESIGN_HINTS.matches)).toBeTruthy()
            expect(saveButton().disabled).toBe(true)
        })
    })

    it("with no moment, Milestone can't be picked and says what unlocks it", async () => {
        mocks.playerCard = { data: makePlayerCard({ milestones: [], milestone: null }), isPending: false }
        await open(PLAYER)
        expect(radio(/^Milestone/).getAttribute("aria-disabled")).toBe("true")
        expect(hintOf(/^Milestone/)).toBe(PLAYER_DESIGN_HINTS.milestones)
        expect(radio(/^Ultimate/).getAttribute("aria-disabled")).toBeNull()

        fireEvent.click(radio(/^Milestone/))
        await settle()
        expect(lastLook()?.design).toBe("ultimate")
    })

    it("with several moments, Milestone offers them and each changes the card", async () => {
        const card = makePlayerCard()
        await open(PLAYER)
        expect(screen.queryByRole("radiogroup", { name: "Moment" })).toBeNull()

        fireEvent.click(radio(/^Milestone/))
        await settle()
        const moments = within(screen.getByRole("radiogroup", { name: "Moment" })).getAllByRole("radio")
        expect(moments).toHaveLength(card.milestones.length)
        expect(moments[0].textContent).toBe("Badge · Playmaker · Silver")
        expect(moments[1].textContent).toMatch(/^Hat-trick · vs Wayanad Youth · 23 Sep/)
        expect(moments[3].textContent).toMatch(/^Player of the match · vs Thrissur Tigers · 8 Jun/)
        // The newest is the one shown first.
        expect(moments[0].getAttribute("aria-checked")).toBe("true")
        expect(lastTarget()).toMatchObject({ kind: "player", milestone: card.milestones[0].id })

        fireEvent.click(moments[1])
        await settle()
        expect(moments[1].getAttribute("aria-checked")).toBe("true")
        expect(lastUrl()).toBe(
            `/card/player?design=milestone&format=story&season=2026&milestone=${encodeURIComponent(card.milestones[1].id)}`
        )

        // Another look names no moment.
        fireEvent.click(radio(/^Retro sticker/))
        await settle()
        expect(screen.queryByRole("radiogroup", { name: "Moment" })).toBeNull()
        expect(lastUrl()).toBe("/card/player?design=retro&format=story&season=2026")
    })

    it("with one moment, there is nothing to choose", async () => {
        const card = makePlayerCard()
        mocks.playerCard = {
            data: makePlayerCard({ milestones: card.milestones.slice(0, 1) }),
            isPending: false,
        }
        await open(PLAYER)
        fireEvent.click(radio(/^Milestone/))
        await settle()
        expect(screen.queryByRole("radiogroup", { name: "Moment" })).toBeNull()
        expect(lastTarget()).toMatchObject({ milestone: card.milestones[0].id })
    })

    it("on Free, the four other looks carry the badge and open the plans", async () => {
        mocks.locked = true
        mocks.playerCard = { data: makePlayerCard({ designs: PLAYER_CARD_FREE_DESIGNS }), isPending: false }
        await open(PLAYER)
        expect(screen.getAllByText("Pro")).toHaveLength(4)
        expect(screen.getByText("Unlock every player card design with Pro.")).toBeTruthy()

        fireEvent.click(radio(/^Goatza Black/))
        await settle()
        expect(mocks.upgrade).toHaveBeenCalledWith("playerCards")
        expect(checked(/^Ultimate/)).toBe(true)
        expect(mocks.fetchBlob).toHaveBeenCalledTimes(1)
    })

    it("offers every look when the numbers couldn't be read: the route decides", async () => {
        mocks.playerCard = { data: undefined, isPending: false }
        await open(PLAYER)
        for (const chip of within(screen.getByRole("radiogroup", { name: "Card design" })).getAllByRole("radio")) {
            expect(chip.getAttribute("aria-disabled")).toBeNull()
        }
        expect(lastLook()).toEqual({ design: "ultimate", format: "story", mark: true })
    })

    describe("sharing and saving", () => {
        const shared = vi.fn<(data: ShareData) => Promise<void>>(async () => {})
        const saved: string[] = []

        beforeEach(() => {
            saved.length = 0
            shared.mockClear()
            Object.defineProperty(navigator, "share", { value: shared, configurable: true })
            Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true })
            vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
                saved.push(this.download)
            })
        })
        afterEach(() => {
            Reflect.deleteProperty(navigator, "share")
            Reflect.deleteProperty(navigator, "canShare")
            vi.restoreAllMocks()
        })

        it("use the player card's own file name", async () => {
            await open(PLAYER)
            fireEvent.click(radio(/^Scout sheet/))
            await settle()

            fireEvent.click(saveButton())
            expect(saved).toEqual(["goatza-player-card-2026-scout.png"])

            await act(async () => {
                fireEvent.click(screen.getByRole("button", { name: "Share" }))
            })
            const data = shared.mock.calls[0][0]
            expect(data.files?.[0].name).toBe("goatza-player-card-2026-scout.png")
            expect(data.files?.[0].type).toBe("image/png")
            expect(data.text).toBe("My player card on Goatza")
        })
    })
})
