// @vitest-environment jsdom

/**
 * The share sheet: a locked design opens the plans and changes nothing, the mark
 * can only be turned off where the plan allows it, and the buttons wait for the
 * image that is really asked for.
 */

import type { ReactNode } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { PREVIEW_DEBOUNCE_MS } from "@/features/training/components/TrainingShareSheet/TrainingShareSheet"

import { matchCardFileName, matchCardUrl } from "../../card/matchCardImage"
import type { MatchShareTarget } from "../../store/matchShare.store"
import MatchShareSheet from "./MatchShareSheet"

const mocks = vi.hoisted(() => ({
    fetchBlob: vi.fn(),
    upgrade: vi.fn(),
    toast: vi.fn(),
    locked: true,
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/features/plans/components/ProBadge/ProBadge", () => ({ default: () => <span>Pro</span> }))
vi.mock("../../hooks/useMatchFeatures", () => ({
    useMatchFeatures: () => ({
        of: () => ({ locked: mocks.locked, message: "Unlock more card designs with Pro." }),
        openUpgrade: mocks.upgrade,
    }),
}))
vi.mock("@/features/training/components/TrainingSheet/TrainingSheet", () => ({
    default: ({
        title,
        children,
        footer,
    }: {
        title: string
        children: () => ReactNode
        footer: () => ReactNode
    }) => (
        <div role="dialog" aria-label={title}>
            {children()}
            {footer()}
        </div>
    ),
}))
vi.mock("../../card/matchCardImage", async (original) => ({
    ...(await original<typeof import("../../card/matchCardImage")>()),
    fetchMatchCardBlob: mocks.fetchBlob,
}))

const MATCH: MatchShareTarget = { kind: "match", matchId: "m1", date: "2026-05-09" }
const SEASON: MatchShareTarget = { kind: "season", season: 2026, sportId: "sport-1" }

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

beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:card"), revokeObjectURL: vi.fn() })
    mocks.fetchBlob.mockReset().mockImplementation(async () => new Blob(["x"], { type: "image/png" }))
    mocks.upgrade.mockReset()
    mocks.locked = true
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

it("names the sheet after what is shared", async () => {
    await open(SEASON)
    expect(screen.getByRole("dialog", { name: "Share your 2026 season" })).toBeTruthy()
    expect(screen.getByAltText("Your season card")).toBeTruthy()
})

it("builds the card's address and file name", () => {
    const look = { design: "bold", format: "story", mark: true } as const
    expect(matchCardUrl(MATCH, look)).toBe("/card/match/m1?design=bold&format=story")
    expect(matchCardUrl(SEASON, { ...look, mark: false })).toBe(
        "/card/season?design=bold&format=story&mark=0&season=2026&sport_id=sport-1"
    )
    expect(matchCardFileName(MATCH)).toBe("goatza-match-2026-05-09.png")
    expect(matchCardFileName(SEASON)).toBe("goatza-season-2026.png")
})
