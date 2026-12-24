// @vitest-environment jsdom
/**
 * The React half of the 3D player; the engine is a stand-in. What this pins:
 * nothing is built until it is on screen, and never under reduced motion or
 * reduced data before the tap; the controls reach the engine; it is paused off
 * screen and taken down when its tab closes; an equal animation in a new object
 * rebuilds nothing; lost graphics are rebuilt, but not for ever; a second
 * player leaves a play button here; and a phone without 3D says so.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { drillAnimationSchema } from "../../drillAnimation"
import DrillPlayer from "./DrillPlayer"
import fixtures from "./engine/__fixtures__/drillAnimations.json"
import type { DrillPlayerOptions } from "./engine/player"

const mocks = vi.hoisted(() => ({
    create: vi.fn(),
    engine: { setVisible: vi.fn(), setPlaying: vi.fn(), setSpeed: vi.fn(), setView: vi.fn(), dispose: vi.fn() },
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("@/shared/components/ui/MediaLoading/MediaLoading", () => ({
    default: ({ active }: { active: boolean }) => (active ? <span data-testid="loading" /> : null),
}))
vi.mock("./engine/player", () => ({ createDrillPlayer: mocks.create }))

const taps = () => drillAnimationSchema.parse(fixtures["toe-taps"])
const lunge = () => drillAnimationSchema.parse(fixtures["reverse-lunge-knee-drive"])
const options = (call = 0) => mocks.create.mock.calls[call][0] as DrillPlayerOptions

type Props = Partial<React.ComponentProps<typeof DrillPlayer>>
const player = (props: Props = {}) => (
    <DrillPlayer animation={taps()} name="Toe taps" active visible holdStill={false} {...props} />
)
const ready = () => screen.findByRole("button", { name: "Pause" })

beforeEach(() => {
    mocks.create.mockReset().mockImplementation(() => mocks.engine)
    Object.values(mocks.engine).forEach((fn) => fn.mockReset())
})
afterEach(cleanup)

describe("when it is built", () => {
    it("once it is on screen, then only paused", async () => {
        const { rerender } = render(player({ visible: false }))
        await act(async () => {})
        expect(mocks.create).not.toHaveBeenCalled()

        rerender(player())
        await ready()
        expect(mocks.create).toHaveBeenCalledTimes(1)

        rerender(player({ visible: false }))
        expect(mocks.engine.setVisible).toHaveBeenLastCalledWith(false)
        expect(mocks.engine.dispose).not.toHaveBeenCalled()
        rerender(player())
        expect(mocks.engine.setVisible).toHaveBeenLastCalledWith(true)
        expect(mocks.create).toHaveBeenCalledTimes(1)
    })

    it("held still: nothing is fetched until the tap", async () => {
        render(player({ holdStill: true, posterUrl: "https://cdn/p.webp" }))
        await act(async () => {})
        expect(mocks.create).not.toHaveBeenCalled()
        expect(document.querySelector("img")?.getAttribute("src")).toBe("https://cdn/p.webp")

        fireEvent.click(screen.getByRole("button", { name: "Play Toe taps" }))
        await ready()
        expect(mocks.create).toHaveBeenCalledTimes(1)
        expect(document.querySelector("img")).toBeNull()
    })

    it("an equal animation in a new object rebuilds nothing; another drill does", async () => {
        const { rerender } = render(player())
        await ready()
        rerender(player({ animation: taps() }))
        await act(async () => {})
        expect(mocks.create).toHaveBeenCalledTimes(1)

        rerender(player({ animation: lunge() }))
        await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2))
        expect(mocks.engine.dispose).toHaveBeenCalledTimes(1)
    })

    it("is taken down when its tab closes and when it unmounts", async () => {
        const { rerender, unmount } = render(player())
        await ready()
        rerender(player({ active: false }))
        expect(mocks.engine.dispose).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole("button")).toBeNull()

        rerender(player())
        await ready()
        unmount()
        expect(mocks.engine.dispose).toHaveBeenCalledTimes(2)
    })
})

describe("the controls", () => {
    it("open on the drill's own view and reach the engine", async () => {
        render(player({ animation: lunge(), name: "Lunge" }))
        await ready()
        expect(options().view).toBe("side")
        expect(screen.getByRole("button", { name: "Side" }).getAttribute("aria-pressed")).toBe("true")

        fireEvent.click(screen.getByRole("button", { name: "Behind" }))
        expect(mocks.engine.setView).toHaveBeenCalledWith("back")
        expect(screen.getByRole("button", { name: "Side" }).getAttribute("aria-pressed")).toBe("false")

        fireEvent.click(screen.getByRole("button", { name: "Slow" }))
        expect(mocks.engine.setSpeed).toHaveBeenLastCalledWith(0.45)
        fireEvent.click(screen.getByRole("button", { name: "Pause" }))
        expect(mocks.engine.setPlaying).toHaveBeenLastCalledWith(false)
        expect(screen.getByRole("button", { name: "Play" })).toBeTruthy()
    })

    it("no preset is on once it is turned by hand", async () => {
        render(player())
        await ready()
        act(() => options().onTurned())
        expect(document.querySelectorAll("[role=group] [aria-pressed=true]")).toHaveLength(0)
    })
})

describe("what can go wrong", () => {
    it("lost graphics are built again, as they were, but not for ever", async () => {
        render(player())
        await ready()
        fireEvent.click(screen.getByRole("button", { name: "Top" }))
        fireEvent.click(screen.getByRole("button", { name: "Slow" }))

        act(() => options().onLost("context"))
        await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2))
        expect(options(1).view).toBe("top")
        expect(mocks.engine.setSpeed).toHaveBeenLastCalledWith(0.45)

        act(() => options(1).onLost("context"))
        await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(3))
        act(() => options(2).onLost("context"))
        expect(await screen.findByText("This device can't show the 3D view.")).toBeTruthy()
        expect(mocks.create).toHaveBeenCalledTimes(3)
    })

    it("another player took over: a play button, and a tap brings it back", async () => {
        render(player())
        await ready()
        act(() => options().onLost("replaced"))
        fireEvent.click(screen.getByRole("button", { name: "Play Toe taps" }))
        await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2))
        await ready()
    })

    it("a phone without 3D: the poster and a sentence", async () => {
        mocks.create.mockImplementation(() => {
            throw new Error("no WebGL")
        })
        render(player({ posterUrl: "https://cdn/p.webp" }))
        expect(await screen.findByText("This device can't show the 3D view.")).toBeTruthy()
        expect(document.querySelector("img")).toBeTruthy()
        expect(screen.queryByTestId("loading")).toBeNull()
    })

    it("waits for the page to be in front before it builds", async () => {
        const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true)
        render(player())
        await act(async () => {})
        expect(mocks.create).not.toHaveBeenCalled()
        hidden.mockReturnValue(false)
        fireEvent(document, new Event("visibilitychange"))
        await ready()
        hidden.mockRestore()
    })
})

