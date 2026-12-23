// @vitest-environment jsdom

/**
 * MatchDetailModal — the read, and the ways out of it.
 *
 * What is pinned here is what the modal PROMISES rather than how it looks:
 *
 *   1. It renders the entry it is given on every render, so an edit that saves
 *      underneath shows through.
 *   2. A fixture is a different screen: how far off it is, the last meetings,
 *      the note written before it, and "Add result" once it has kicked off.
 *   3. Deleting asks first, stays open while the request runs, closes only on
 *      success, and on failure says why in place.
 *   4. Every close goes through the history entry, so one back press closes this
 *      and nothing else. Those closes land on popstate, so they are awaited.
 *
 * The data layer is mocked. `useDeleteMatch` is tested where it lives, and a
 * real QueryClient here would only add ways for this to fail for reasons that
 * have nothing to do with the screen.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render as renderBare, screen, within } from "@testing-library/react"

import { useMatchShareStore } from "../../store/matchShare.store"
import { logged, makeEntry as makeRow, makeFixtureEntry } from "../../testing"
import type { MatchEntry } from "../../types"
import Modal, { type MatchDetailModalProps } from "./MatchDetailModal"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn() }),
}))

vi.mock("@/shared/components/ImageLightbox/MediaLightbox", () => ({
    default: ({
        media,
        startIndex,
        onClose,
    }: {
        media: { file_url: string }[]
        startIndex?: number
        onClose: () => void
    }) => (
        <div data-testid="lightbox" data-src={media[0].file_url} data-start={startIndex ?? 0}>
            <button type="button" onClick={onClose}>
                Close photo
            </button>
        </div>
    ),
}))

const deleteMutate = vi.fn().mockResolvedValue(undefined)

const meetings = vi.hoisted(() => ({ rows: [] as object[] }))

vi.mock("../../hooks/useMatchDiary", () => ({
    useDeleteMatch: () => ({ mutateAsync: deleteMutate, isPending: false }),
    entryLookupQuery: (matchId: string) => ({
        queryKey: ["match", matchId],
        queryFn: async () => ({ head_to_head_preview: meetings.rows }),
    }),
}))

const render = (ui: React.ReactElement) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return renderBare(ui, {
        wrapper: ({ children }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        ),
    })
}

/** Most tests don't add a result, so they don't say what happens when one is. */
const MatchDetailModal = ({
    onAddResult = () => {},
    ...props
}: Omit<MatchDetailModalProps, "onAddResult"> & { onAddResult?: () => void }) => (
    <Modal onAddResult={onAddResult} {...props} />
)

const showToast = vi.fn()

vi.mock("@/shared/components/ui/Toast/Toast", () => ({
    useToast: () => ({ show: showToast, dismiss: vi.fn(), dismissAll: vi.fn() }),
}))

afterEach(async () => {
    cleanup()
    // jsdom keeps one history for the whole file. Let a pop still in flight land,
    // then wipe the entry we are left on so the next test starts at depth 0.
    await new Promise((resolve) => setTimeout(resolve, 20))
    window.history.replaceState(null, "")
    deleteMutate.mockClear()
    showToast.mockClear()
    meetings.rows = []
    useMatchShareStore.setState({ target: null })
})

/**
 * The modal renders through `Portal` into <body>, NOT into the container
 * testing-library hands back — so an assertion made against `container` here
 * would pass against an empty div and prove nothing. Everything reads the
 * document, the same place `screen` looks.
 */
const modal = () => document.body

const makeEntry = (overrides: Partial<MatchEntry> = {}): MatchEntry =>
    makeRow({
        date: "2026-08-15",
        kickoff_time: "16:00:00",
        team_display: "Kochi United",
        opponent_name: "Kannur FC",
        match_type: "school_college",
        minutes_played: 60,
        position: { id: "pos-lw", name: "Left wing" },
        self_rating: 4,
        stats: [logged("Goals", 2)],
        ...overrides,
    })

/** The trash icon, then the ConfirmDialog's own Delete. */
const confirmDelete = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Delete match" }))
    expect(deleteMutate).not.toHaveBeenCalled()

    const dialog = screen.getByRole("alertdialog")
    fireEvent.click(
        Array.from(dialog.querySelectorAll("button")).find(
            (button) => button.textContent === "Delete"
        ) as HTMLButtonElement
    )
    await vi.waitFor(() => expect(deleteMutate).toHaveBeenCalledWith("match-1"))
}

describe("reading a match", () => {
    it("leads with the score, then when and what", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({
                    competition_name: "District League",
                    venue_type: "home",
                    match_format: "seven",
                    appearance: "started",
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        const dialog = screen.getByRole("dialog")
        expect(dialog.getAttribute("aria-modal")).toBe("true")
        // The heading the dialog is labelled by is the scoreline.
        expect(
            document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")
                ?.textContent
        ).toBe("Kochi United 3 – 1 Kannur FC")

        expect(
            screen.getByText(/^Sat 15 Aug.* · 4:00 PM · District League · Home · 7-a-side$/)
        ).toBeTruthy()
        expect(screen.getByText("Win")).toBeTruthy()
        expect(screen.getByText("Started · 60 min")).toBeTruthy()
        expect(screen.getByText("Left wing")).toBeTruthy()
        expect(screen.getByText("How you felt you played")).toBeTruthy()
        // "Goals", not "2.00 Goals".
        expect(screen.getByText("2")).toBeTruthy()
    })

    it("says who won a shootout, and by how much", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({
                    team_score: 1,
                    opponent_score: 1,
                    score_display: "1–1 (4–3 pens)",
                    decided_on_penalties: true,
                    team_penalties: 4,
                    opponent_penalties: 3,
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )
        expect(screen.getByText("Won on pens")).toBeTruthy()
        expect(screen.getByText("4–3 on penalties")).toBeTruthy()
    })

    it("names an old match that never had a score by who played", () => {
        const old = { team_score: null, opponent_score: null, score_display: null }
        const { unmount } = render(
            <MatchDetailModal entry={makeEntry(old)} onEdit={vi.fn()} onClose={vi.fn()} />
        )
        expect(screen.getByRole("heading", { name: "Kochi United vs Kannur FC" })).toBeTruthy()
        unmount()

        render(
            <MatchDetailModal
                entry={makeEntry({ ...old, team_display: "", opponent_name: "  " })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )
        // STALE (was "Match", from matchTitle): the header is the match-up now,
        // so a match with no names says whose sides they were.
        expect(screen.getByRole("heading", { name: "My team vs Opponent" })).toBeTruthy()
    })

    describe("the match-up header", () => {
        const header = () => screen.getByRole("heading").parentElement as HTMLElement

        it("puts the score between two crests, and the heading reads as a scoreline", () => {
            render(
                <MatchDetailModal
                    entry={makeEntry({ venue_type: "home" })}
                    onEdit={vi.fn()}
                    onClose={vi.fn()}
                />
            )
            const heading = screen.getByRole("heading")
            expect(heading.textContent).toBe("Kochi United 3 – 1 Kannur FC")
            expect(heading.id).toBe(screen.getByRole("dialog").getAttribute("aria-labelledby"))
            // The crests are beside the heading, hidden from a screen reader.
            const mine = header().querySelector('svg[data-crest="mine"]')
            const theirs = header().querySelector('svg[data-crest="opponent"]')
            expect(mine?.getAttribute("aria-hidden")).toBe("true")
            expect(theirs?.textContent).toBe("KF")
            expect(heading.contains(mine)).toBe(false)
            // HOME under my team, out of the heading too.
            const tag = within(header()).getByText("Home")
            expect(tag.getAttribute("aria-hidden")).toBe("true")
            expect(within(header()).queryByText("VS")).toBeNull()
        })

        it("says VS and the result's letter when there is no score", () => {
            render(
                <MatchDetailModal
                    entry={makeEntry({
                        team_score: null,
                        opponent_score: null,
                        score_display: null,
                        result: "draw",
                    })}
                    onEdit={vi.fn()}
                    onClose={vi.fn()}
                />
            )
            expect(screen.getByRole("heading", { name: "Kochi United vs Kannur FC" })).toBeTruthy()
            expect(within(header()).getByText("VS")).toBeTruthy()
            expect(within(header()).getByText("D")).toBeTruthy()
        })

        it("keeps the shootout under it", () => {
            render(
                <MatchDetailModal
                    entry={makeEntry({
                        team_score: 2,
                        opponent_score: 2,
                        decided_on_penalties: true,
                        team_penalties: 5,
                        opponent_penalties: 4,
                    })}
                    onEdit={vi.fn()}
                    onClose={vi.fn()}
                />
            )
            expect(screen.getByRole("heading").textContent).toBe("Kochi United 2 – 2 Kannur FC")
            expect(screen.getByText("5–4 on penalties")).toBeTruthy()
        })
    })

    it("drops the kick-off when there is no time on the entry", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({ kickoff_time: null })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        expect(screen.getByText(/^Sat 15 Aug/).textContent).not.toMatch(/[AP]M/)
    })

    it("says how each goal went in, every highlight and the video", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({
                    goals: [
                        { method: "header", method_label: "Header", minute: 12 },
                        { method: "penalty", method_label: "Penalty", minute: null },
                    ],
                    highlights: ["hat_trick", "player_of_match", "captain"],
                    video_url: "https://youtu.be/abc",
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )
        expect(screen.getByText(/Header/).textContent).toBe("Header · 12'")
        expect(screen.getByText("Penalty")).toBeTruthy()
        for (const chip of ["Hat-trick", "MOTM", "Captain"]) {
            expect(screen.getByText(chip)).toBeTruthy()
        }
        const video = screen.getByRole("link", { name: "Watch video" })
        expect(video.getAttribute("href")).toBe("https://youtu.be/abc")
        expect(video.getAttribute("rel")).toContain("noopener")
    })

    it("heads them by what they are, however many were described", () => {
        // Two scored, one described: "My goal" would be wrong.
        render(
            <MatchDetailModal
                entry={makeEntry({
                    stats: [logged("Goals", 2)],
                    goals: [{ method: "header", method_label: "Header", minute: 12 }],
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )
        expect(screen.getByRole("heading", { name: "How I scored" })).toBeTruthy()
        expect(screen.queryByRole("heading", { name: /^My goals?$/ })).toBeNull()
    })

    it("shares the match from its main button", () => {
        render(<MatchDetailModal entry={makeEntry()} onEdit={vi.fn()} onClose={vi.fn()} />)
        fireEvent.click(screen.getByRole("button", { name: "Share" }))
        expect(useMatchShareStore.getState().target).toEqual({
            kind: "match",
            matchId: "match-1",
            date: "2026-08-15",
        })
    })

    it("reads a cricket ball count back as overs", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({
                    stats: [logged("Balls bowled", 27)],
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        // 27 balls is four overs and three balls. The catalog stores balls
        // because overs do not sum as decimals; this is where that is undone.
        expect(modal().textContent).toContain("4.3")
        expect(modal().textContent).toContain("Overs")
        expect(modal().textContent).not.toContain("27")
    })

    it("shows the entry it is handed on every render, so an edit shows through", () => {
        const { rerender } = render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        expect(screen.getByRole("heading").textContent).toContain("Kannur FC")
        expect(screen.getByText("Win")).toBeTruthy()

        // The same match as the list now holds it, after the sheet saved.
        rerender(
            <MatchDetailModal
                entry={makeEntry({
                    opponent_name: "Kannur FC Reserves",
                    team_score: 0,
                    result: "loss",
                    minutes_played: 90,
                    notes: "Second half only.",
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        expect(screen.getByRole("heading").textContent).toBe(
            "Kochi United 0 – 1 Kannur FC Reserves"
        )
        expect(screen.getByText("Loss")).toBeTruthy()
        expect(screen.getByText("90 min")).toBeTruthy()
        expect(screen.getByText("Second half only.")).toBeTruthy()
        expect(screen.queryByText("Win")).toBeNull()
    })

    it("renders no empty sections for a match with nothing attached", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({
                    team_score: null,
                    opponent_score: null,
                    score_display: null,
                    result: "na",
                    stats: [],
                    self_rating: null,
                    minutes_played: null,
                    position: null,
                    career_entry: null,
                    notes: "",
                    photo_url: "",
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        // `na` prints NO chip — "Not applicable" is a database value.
        expect(screen.queryByText("Win")).toBeNull()
        expect(screen.queryByText("Loss")).toBeNull()
        expect(screen.queryByText("Draw")).toBeNull()
        expect(screen.queryByText(/not applicable/i)).toBeNull()

        expect(screen.queryByText("How you felt you played")).toBeNull()
        expect(screen.queryByText("Your note")).toBeNull()
        expect(screen.queryByText("Playing for")).toBeNull()
        expect(modal().querySelector("img")).toBeNull()

        // The one thing that always has a value stays.
        expect(screen.getByText(/School \/ College/)).toBeTruthy()
    })

    it("opens the photo full size", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({
                    photos: [
                        { id: "p1", url: "https://example.test/photo.jpg", public_id: "p1" },
                    ],
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        expect(screen.queryByTestId("lightbox")).toBeNull()

        fireEvent.click(screen.getByRole("button", { name: "View photo 1 of 1" }))

        expect(screen.getByTestId("lightbox").getAttribute("data-src")).toBe(
            "https://example.test/photo.jpg"
        )
    })

    it("a photo that fails to load is a Photo unavailable tile, not a button", () => {
        render(
            <MatchDetailModal
                entry={makeEntry({
                    photos: [
                        { id: "p1", url: "https://example.test/gone.jpg", public_id: "p1" },
                        { id: "p2", url: "https://example.test/fine.jpg", public_id: "p2" },
                    ],
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        const first = screen.getByRole("button", { name: "View photo 1 of 2" })
        fireEvent.error(first.querySelector("img")!)

        // The failed one: words and an icon, nothing to tap.
        expect(screen.queryByRole("button", { name: "View photo 1 of 2" })).toBeNull()
        const tile = screen.getByText("Photo unavailable").parentElement!
        expect(tile.tagName).not.toBe("BUTTON")
        expect(tile.closest("button")).toBeNull()
        expect(tile.querySelector("[data-icon='mdi:image-off-outline']")).toBeTruthy()
        expect(tile.querySelector("img")).toBeNull()
        fireEvent.click(tile)
        expect(screen.queryByTestId("lightbox")).toBeNull()

        // The other still opens, at its own place in the set.
        fireEvent.click(screen.getByRole("button", { name: "View photo 2 of 2" }))
        expect(screen.getByTestId("lightbox").getAttribute("data-start")).toBe("1")
    })

    it("keeps the verified club tick, on a verified stint only", () => {
        const stint = {
            id: "career-1",
            title: "Striker",
            organization_name: "Riverside FC",
            organization: null,
        }
        const { unmount } = render(
            <MatchDetailModal
                entry={makeEntry({
                    career_entry: { ...stint, verification_status: "pending" },
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        expect(screen.getByText("Riverside FC")).toBeTruthy()
        expect(screen.queryByLabelText("Verified")).toBeNull()
        unmount()

        render(
            <MatchDetailModal
                entry={makeEntry({
                    career_entry: { ...stint, verification_status: "verified" },
                })}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        expect(screen.getByLabelText("Verified")).toBeTruthy()
    })
})

describe("a fixture", () => {
    const fixture = makeFixtureEntry({
        date: "2020-05-09",
        kickoff_time: "16:00:00",
        team_display: "Kochi United",
        opponent_name: "Kannur FC",
        notes: "Their left back is slow.",
    })

    const addResult = () =>
        screen.getByRole("button", { name: /^Add result/ }) as HTMLButtonElement

    it("has nothing only a played match has, and keeps the prep note", () => {
        render(<MatchDetailModal entry={fixture} onEdit={vi.fn()} onClose={vi.fn()} />)

        expect(screen.getByText("Missing result")).toBeTruthy()
        expect(screen.getByText("Your prep note")).toBeTruthy()
        expect(screen.queryByText("How you felt you played")).toBeNull()
        expect(screen.queryByRole("button", { name: "Share" })).toBeNull()
        expect(modal().querySelector('[data-icon="mdi:star"]')).toBeNull()
    })

    it("goes straight to the result, or to the edit, without closing itself", () => {
        const onEdit = vi.fn()
        const onAddResult = vi.fn()
        const onClose = vi.fn()
        render(
            <MatchDetailModal
                entry={fixture}
                onEdit={onEdit}
                onAddResult={onAddResult}
                onClose={onClose}
            />
        )

        fireEvent.click(addResult())
        expect(onAddResult).toHaveBeenCalledTimes(1)
        expect(onEdit).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole("button", { name: "Edit fixture" }))
        expect(onEdit).toHaveBeenCalledTimes(1)
        // It stays mounted under the sheet, so closing the sheet lands back here.
        expect(onClose).not.toHaveBeenCalled()
    })

    it("takes no result before kick-off", () => {
        render(
            <MatchDetailModal
                entry={{ ...fixture, date: "2099-05-09" }}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )
        expect(addResult().disabled).toBe(true)
        expect(addResult().textContent).toBe("Add result after kick-off")
        expect(screen.getByText(/^in \d+ days$/)).toBeTruthy()
    })

    it("shows the last meetings with this opponent", async () => {
        meetings.rows = [
            { match_id: "m1", date: "2020-03-01", score_display: "2–2", result: "draw" },
            { match_id: "m2", date: "2019-03-01", score_display: null, result: "win" },
        ]
        render(<MatchDetailModal entry={fixture} onEdit={vi.fn()} onClose={vi.fn()} />)
        expect(await screen.findByText("Last 2 vs Kannur FC")).toBeTruthy()
        expect(screen.getByRole("img", { name: "Drawn 2–2" })).toBeTruthy()
        expect(screen.getByRole("img", { name: "Won" })).toBeTruthy()
    })
})

describe("deleting", () => {
    it("asks first, and closes with a toast once the delete has succeeded", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        await confirmDelete()

        await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
        expect(showToast).toHaveBeenCalledWith(
            expect.objectContaining({ title: "Match deleted", variant: "success" })
        )
    })

    it("stays open and shows the pending state until the request answers", async () => {
        let resolveDelete: () => void = () => {}
        deleteMutate.mockReturnValueOnce(
            new Promise<void>((resolve) => {
                resolveDelete = resolve
            })
        )
        const onClose = vi.fn()
        const onDeletingChange = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
                onDeletingChange={onDeletingChange}
            />
        )

        await confirmDelete()

        // The row has left the list by now. The modal must not go with it.
        expect(await screen.findByText("Deleting…")).toBeTruthy()
        expect(onDeletingChange).toHaveBeenCalledWith(true)
        expect(onClose).not.toHaveBeenCalled()
        expect(
            (screen.getByRole("button", { name: "Close" }) as HTMLButtonElement)
                .disabled
        ).toBe(true)

        // The confirm plays its exit before it unmounts; let it go, so the
        // check below is about a NEW confirm opening, not the old one leaving.
        await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())

        // The trash button only says it is unavailable, and ignores a press.
        const trash = screen.getByRole("button", {
            name: "Delete match",
        }) as HTMLButtonElement
        expect(trash.disabled).toBe(false)
        expect(trash.getAttribute("aria-disabled")).toBe("true")
        fireEvent.click(trash)
        expect(screen.queryByRole("alertdialog")).toBeNull()

        // Nor can Esc, the backdrop or a back press close it from under the request.
        fireEvent.keyDown(window, { key: "Escape" })
        fireEvent.click(screen.getByRole("dialog").parentElement as HTMLElement)
        act(() => window.history.back())
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(onClose).not.toHaveBeenCalled()
        expect(screen.getByText("Deleting…")).toBeTruthy()

        resolveDelete()

        await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })

    it("shows the error in place on a failure, and stays open", async () => {
        deleteMutate.mockRejectedValueOnce(new Error("Nope"))
        const onClose = vi.fn()
        const onDeletingChange = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
                onDeletingChange={onDeletingChange}
            />
        )

        await confirmDelete()

        const error = await screen.findByRole("alert")
        expect(error.textContent).toContain("Nope")
        expect(onClose).not.toHaveBeenCalled()
        expect(onDeletingChange).toHaveBeenLastCalledWith(false)

        // Back to normal, and the hook is what toasts, so this does not again.
        expect(screen.getByRole("button", { name: "Edit match" })).toBeTruthy()
        expect(showToast).not.toHaveBeenCalled()
    })

    it("gets focus back from the confirm, and keeps it after a failure", async () => {
        deleteMutate.mockRejectedValueOnce(new Error("Nope"))

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={vi.fn()}
            />
        )

        const trash = screen.getByRole("button", { name: "Delete match" })
        trash.focus()

        await confirmDelete()
        await screen.findByRole("alert")
        // The confirm hands focus back as it UNMOUNTS, which is after its exit
        // has played — until then focus is still on its own Delete button.
        await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())

        // Not <body>, which is where it lands if this button was disabled when
        // the confirm handed focus back.
        expect(document.activeElement).toBe(trash)
        expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
            true
        )
    })

    it("backs out of the confirm without deleting", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        fireEvent.click(screen.getByRole("button", { name: "Delete match" }))
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

        await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
        expect(deleteMutate).not.toHaveBeenCalled()
        expect(onClose).not.toHaveBeenCalled()
        expect(screen.getByRole("button", { name: "Edit match" })).toBeTruthy()
    })

    it("lets Escape leave the confirm before it leaves the modal", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        fireEvent.click(screen.getByRole("button", { name: "Delete match" }))
        fireEvent.keyDown(document, { key: "Escape" })

        await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
        expect(onClose).not.toHaveBeenCalled()

        fireEvent.keyDown(window, { key: "Escape" })
        await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })
})

describe("closing", () => {
    it("closes on Escape", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        fireEvent.keyDown(window, { key: "Escape" })
        await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })

    it("leaves Escape alone while the sheet is open on top of it", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                covered
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        fireEvent.keyDown(window, { key: "Escape" })
        await new Promise((resolve) => setTimeout(resolve, 20))

        expect(onClose).not.toHaveBeenCalled()
    })

    it("closes on a back press", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        act(() => window.history.back())

        await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })

    it("closes on a backdrop click, but not on a click inside the dialog", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        const dialog = screen.getByRole("dialog")

        fireEvent.click(dialog)
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(onClose).not.toHaveBeenCalled()

        fireEvent.click(dialog.parentElement as HTMLElement)
        await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })

    it("closes on the ✕", async () => {
        const onClose = vi.fn()

        render(
            <MatchDetailModal
                entry={makeEntry()}
                onEdit={vi.fn()}
                onClose={onClose}
            />
        )

        fireEvent.click(screen.getByRole("button", { name: "Close" }))
        await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })
})
