// @vitest-environment jsdom
/**
 * How an exercise is shown. What this pins: unusable media is dropped (and
 * with none left, the thumbnail or nothing); tabs switch between clips; a clip
 * is muted, looping, inline and exempt from the playback guard
 * (`data-playback-exempt`) and plays once on screen; under reduced motion it
 * is held still behind a play button and nothing is fetched until the tap; a
 * YouTube segment is muted with its start/end, credited "Video: {credit} ·
 * YouTube" with a link to the watch page, and falls back to "Watch on YouTube"
 * when the player fails; a 3D drill gets `DrillPlayer` in a box of its own
 * shape, and one this version can't draw is dropped like any unusable row.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { exerciseMediaSchema, type ExerciseMedia } from "../../types"
import drills from "../DrillPlayer/engine/__fixtures__/drillAnimations.json"
import ExerciseMediaPlayer, { youtubeWatchUrl } from "./ExerciseMediaPlayer"

const mocks = vi.hoisted(() => ({
    reducedMotion: false,
    loadYT: vi.fn(),
    ytOptions: null as null | {
        videoId: string
        playerVars: Record<string, unknown>
        events: { onReady: (e: unknown) => void; onError: () => void }
    },
}))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("@/shared/hooks/useMediaQuery", () => ({ useMediaQuery: () => mocks.reducedMotion }))
vi.mock("@/shared/hooks/useVideoLoading", () => ({ useVideoLoading: () => false }))
vi.mock("@/shared/components/ui/MediaLoading/MediaLoading", () => ({ default: () => null }))
vi.mock("@/shared/media/playback", () => ({
    PLAYBACK_EXEMPT_ATTR: "data-playback-exempt",
    prefersReducedData: () => false,
    whenFirstFrame: () => () => {},
}))
vi.mock("../DrillPlayer/DrillPlayer", () => ({
    default: (props: { name: string; active: boolean; posterUrl?: string | null }) => (
        <div data-testid="drill" data-active={props.active} data-poster={props.posterUrl ?? ""}>{props.name}</div>
    ),
}))
vi.mock("./youtubeApi", () => ({ loadYouTubeApi: () => mocks.loadYT() }))

const media = (overrides: Partial<ExerciseMedia> & { id: string; kind: string }): ExerciseMedia =>
    exerciseMediaSchema.parse({
        label: "",
        url: null,
        poster_url: null,
        youtube_id: null,
        start_seconds: null,
        end_seconds: null,
        credit: "",
        source_url: null,
        duration_seconds: null,
        width: null,
        height: null,
        animation: null,
        ...overrides,
    })

const clip = (id: string, label = "") => media({ id, kind: "video", url: `https://cdn/${id}.mp4`, poster_url: `https://cdn/${id}.jpg`, label })
const photo = (id: string, label = "") => media({ id, kind: "image", url: `https://cdn/${id}.jpg`, label })
const youtube = (overrides: Partial<ExerciseMedia> = {}) =>
    media({ id: "yt", kind: "youtube", youtube_id: "abc123", start_seconds: 12.7, end_seconds: 20.2, credit: "Coach Sam", ...overrides })

const play = vi.fn(() => Promise.resolve())
const pause = vi.fn()

class FakeObserver {
    constructor(private callback: (entries: { intersectionRatio: number }[]) => void) {}
    observe() {
        this.callback([{ intersectionRatio: 1 }])
    }
    disconnect() {}
    unobserve() {}
}

beforeEach(() => {
    mocks.reducedMotion = false
    mocks.ytOptions = null
    mocks.loadYT.mockReset()
    play.mockClear()
    pause.mockClear()
    Object.defineProperty(HTMLMediaElement.prototype, "play", { value: play, configurable: true, writable: true })
    Object.defineProperty(HTMLMediaElement.prototype, "pause", { value: pause, configurable: true, writable: true })
    ;(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver
})

afterEach(cleanup)

describe("what is shown", () => {
    it("nothing usable and no thumbnail: nothing at all", () => {
        const { container } = render(
            <ExerciseMediaPlayer media={[media({ id: "v", kind: "video" }), media({ id: "y", kind: "youtube" })]} name="Toe taps" />
        )
        expect(container.innerHTML).toBe("")
    })

    it("nothing usable: the thumbnail", () => {
        render(<ExerciseMediaPlayer media={[]} name="Toe taps" fallbackThumb="https://cdn/thumb.jpg" />)
        expect(screen.getByRole("img", { name: "Toe taps" }).getAttribute("src")).toBe("https://cdn/thumb.jpg")
    })

    it("one clip: no tabs", () => {
        render(<ExerciseMediaPlayer media={[clip("a")]} name="Toe taps" />)
        expect(screen.queryByRole("tablist")).toBeNull()
    })
})

describe("a clip", () => {
    it("is muted, looping, inline, exempt from the playback guard, and plays on screen", async () => {
        const { container } = render(<ExerciseMediaPlayer media={[clip("a", "Front")]} name="Toe taps" />)
        const video = container.querySelector("video") as HTMLVideoElement
        expect(video).toBeTruthy()
        expect(video.muted).toBe(true)
        expect(video.hasAttribute("loop")).toBe(true)
        expect(video.hasAttribute("playsinline")).toBe(true)
        expect(video.getAttribute("data-playback-exempt")).toBe("")
        expect(video.getAttribute("aria-label")).toBe("Toe taps, Front")
        expect(video.getAttribute("src")).toBe("https://cdn/a.mp4")
        await waitFor(() => expect(play).toHaveBeenCalled())
        expect(screen.queryByRole("button", { name: "Play Toe taps" })).toBeNull()
    })

    it("under reduced motion is held still behind a play button, nothing fetched until the tap", async () => {
        mocks.reducedMotion = true
        const { container } = render(<ExerciseMediaPlayer media={[clip("a")]} name="Toe taps" />)
        expect(container.querySelector("video")).toBeNull()
        expect(play).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole("button", { name: "Play Toe taps" }))
        expect(container.querySelector("video")).toBeTruthy()
        await waitFor(() => expect(play).toHaveBeenCalled())
        expect(screen.queryByRole("button", { name: "Play Toe taps" })).toBeNull()
    })

    it("a refused play() asks for a tap", async () => {
        play.mockImplementationOnce(() => Promise.reject(new Error("NotAllowedError")))
        render(<ExerciseMediaPlayer media={[clip("a")]} name="Toe taps" />)
        expect(await screen.findByRole("button", { name: "Play Toe taps" })).toBeTruthy()
    })
})

describe("tabs", () => {
    it("switch between clips and photos; unnamed ones are numbered", () => {
        render(<ExerciseMediaPlayer media={[clip("a", "Front"), photo("b", "Side"), photo("c")]} name="Toe taps" />)
        const tabs = screen.getAllByRole("tab")
        expect(tabs.map((t) => t.textContent)).toEqual(["Front", "Side", "Photo 3"])
        expect(tabs[0].getAttribute("aria-selected")).toBe("true")

        const sidePanel = document.getElementById("media-panel-b") as HTMLElement
        expect(sidePanel.hidden).toBe(true)
        fireEvent.click(tabs[1])
        expect(screen.getAllByRole("tab")[1].getAttribute("aria-selected")).toBe("true")
        expect(sidePanel.hidden).toBe(false)
        expect((document.getElementById("media-panel-a") as HTMLElement).hidden).toBe(true)
        expect(sidePanel.querySelector("img")?.getAttribute("alt")).toBe("Toe taps, Side")
    })

    it("an inactive clip is paused", async () => {
        render(<ExerciseMediaPlayer media={[clip("a", "Front"), clip("b", "Side")]} name="Toe taps" />)
        await waitFor(() => expect(play).toHaveBeenCalledTimes(1))
        pause.mockClear()
        fireEvent.click(screen.getByRole("tab", { name: "Side" }))
        await waitFor(() => expect(play).toHaveBeenCalledTimes(2))
        expect(pause).toHaveBeenCalled()
    })
})

describe("a 3D drill", () => {
    const drill = (animation: unknown = drills["toe-taps"]) =>
        exerciseMediaSchema.parse({ id: "d", kind: "animation", label: "", poster_url: "https://cdn/p.webp", animation })

    it("gets the 3D player, in a box without a shape of its own", () => {
        const { container } = render(<ExerciseMediaPlayer media={[drill()]} name="Toe taps" />)
        expect(screen.getByTestId("drill").getAttribute("data-poster")).toBe("https://cdn/p.webp")
        const box = container.querySelector("[data-kind=animation]") as HTMLElement
        expect(box.style.aspectRatio).toBe("")
    })

    it("sits beside a clip, and only the chosen tab is active", () => {
        render(<ExerciseMediaPlayer media={[drill(), clip("a", "Real clip")]} name="Toe taps" />)
        expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["3D", "Real clip"])
        expect(screen.getByTestId("drill").getAttribute("data-active")).toBe("true")
        fireEvent.click(screen.getByRole("tab", { name: "Real clip" }))
        expect(screen.getByTestId("drill").getAttribute("data-active")).toBe("false")
    })

    it("says so when it is only there for staff to check", () => {
        const { rerender } = render(<ExerciseMediaPlayer media={[drill(drills["toe-taps"])]} name="Toe taps" />)
        expect(screen.queryByText(/Not live yet/)).toBeNull()
        rerender(<ExerciseMediaPlayer media={[{ ...drill(drills["toe-taps"]), draft: true }]} name="Toe taps" />)
        expect(screen.getByText("Not live yet. Only staff can see this.")).toBeTruthy()
    })

    it("one this version can't draw is dropped", () => {
        const { container } = render(<ExerciseMediaPlayer media={[drill({ ...drills["toe-taps"], v: 3 })]} name="Toe taps" />)
        expect(container.innerHTML).toBe("")
    })

    it("a server that does not send the field yet still parses", () => {
        expect(exerciseMediaSchema.parse({ id: "v", kind: "video", url: "https://cdn/a.mp4" }).animation).toBeNull()
    })
})

describe("YouTube", () => {
    const fakePlayer = () => ({
        playVideo: vi.fn(),
        pauseVideo: vi.fn(),
        mute: vi.fn(),
        seekTo: vi.fn(),
        getCurrentTime: vi.fn(() => 0),
        destroy: vi.fn(),
    })

    const fakeYT = (player = fakePlayer()) => ({
        PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
        Player: vi.fn(function (_el: HTMLElement, options: typeof mocks.ytOptions) {
            mocks.ytOptions = options
            return player
        }),
    })

    it("credits the creator and links to the watch page at the start", () => {
        mocks.loadYT.mockReturnValue(new Promise(() => {}))
        render(<ExerciseMediaPlayer media={[youtube()]} name="Toe taps" />)
        const link = screen.getByRole("link", { name: "Video: Coach Sam · YouTube" })
        expect(link.getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc123&t=12s")
        expect(link.getAttribute("target")).toBe("_blank")
        expect(link.getAttribute("rel")).toBe("noopener noreferrer")
    })

    it("without a credit: 'Video: YouTube'", () => {
        mocks.loadYT.mockReturnValue(new Promise(() => {}))
        render(<ExerciseMediaPlayer media={[youtube({ credit: "" })]} name="Toe taps" />)
        expect(screen.getByRole("link", { name: "Video: YouTube" })).toBeTruthy()
    })

    it("plays the segment muted, from its start to its end", async () => {
        const player = fakePlayer()
        mocks.loadYT.mockResolvedValue(fakeYT(player))
        render(<ExerciseMediaPlayer media={[youtube()]} name="Toe taps" />)
        await waitFor(() => expect(mocks.ytOptions).not.toBeNull())
        expect(mocks.ytOptions?.videoId).toBe("abc123")
        expect(mocks.ytOptions?.playerVars).toMatchObject({ mute: 1, playsinline: 1, controls: 0, start: 12, end: 21 })

        act(() => mocks.ytOptions?.events.onReady({ target: player }))
        expect(player.mute).toHaveBeenCalled()
        expect(player.playVideo).toHaveBeenCalled()
    })

    it("under reduced motion nothing loads until the tap", async () => {
        mocks.reducedMotion = true
        mocks.loadYT.mockResolvedValue(fakeYT())
        render(<ExerciseMediaPlayer media={[youtube()]} name="Toe taps" />)
        expect(mocks.loadYT).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole("button", { name: "Play Toe taps" }))
        await waitFor(() => expect(mocks.loadYT).toHaveBeenCalledTimes(1))
    })

    it("a player that fails falls back to 'Watch on YouTube'", async () => {
        mocks.loadYT.mockRejectedValue(new Error("blocked"))
        render(<ExerciseMediaPlayer media={[youtube()]} name="Toe taps" />)
        const watch = await screen.findByRole("link", { name: "Watch on YouTube" })
        expect(watch.getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc123&t=12s")
    })
})

describe("youtubeWatchUrl", () => {
    it("the source link when there is one, else the watch page with a whole-second start", () => {
        expect(youtubeWatchUrl({ youtube_id: "abc", start_seconds: null, source_url: null })).toBe(
            "https://www.youtube.com/watch?v=abc"
        )
        expect(youtubeWatchUrl({ youtube_id: "abc", start_seconds: 0, source_url: null })).toBe(
            "https://www.youtube.com/watch?v=abc"
        )
        expect(youtubeWatchUrl({ youtube_id: "abc", start_seconds: 65.9, source_url: null })).toBe(
            "https://www.youtube.com/watch?v=abc&t=65s"
        )
        expect(youtubeWatchUrl({ youtube_id: "abc", start_seconds: 5, source_url: "https://youtu.be/abc?t=5" })).toBe(
            "https://youtu.be/abc?t=5"
        )
    })
})
