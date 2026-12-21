// @vitest-environment jsdom

/**
 * MatchDiarySection — who sees what.
 *
 * These are the tests worth having on this component, because every failure
 * mode here is silent. A bug that renders one match to a visitor does not
 * throw, does not fail a typecheck, and looks completely fine to whoever is
 * signed in while they build it — the person it is wrong for is somebody else.
 *
 * Pinned here:
 *   1. Showcase off (a 404) renders NOTHING. Not a heading, not an empty card.
 *      The backend answers 404 uniformly so that "showcase off" cannot be told
 *      apart from "no such player"; a client that rendered a distinct empty
 *      state would hand that distinction straight back.
 *   2. A visitor gets the totals and never an entry, an opponent, or the form
 *      chart of individual self-ratings.
 *   3. The logged-out profile fires nothing at all — that endpoint is
 *      authenticated, and the CV is the surface that faces the public web.
 *   4. The owner gets the diary: card, fixture, recent PLAYED matches, both ways
 *      in. A recent row is a read, and a real failure is not an empty diary.
 *   5. An open sheet or detail modal outlives whatever the section behind it is
 *      showing. Every match write refetches the summary, so a flaky refetch or a
 *      first match would otherwise take the typed form with it.
 */

import { useEffect } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AxiosError, type AxiosResponse } from "axios"

import { logged, makeEntry, makeSummary, makeUpcoming } from "../../testing"
import type { MatchEntry, PlayerMatchSummary, UpcomingMatch } from "../../types"
import MatchDiarySection from "./MatchDiarySection"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

vi.mock("next/link", () => ({
    default: ({
        href,
        children,
    }: {
        href: string
        children: React.ReactNode
    }) => <a href={href}>{children}</a>,
}))

/** Counts real mounts: a remount is what loses what was typed in the sheet. */
const sheetMounted = vi.fn()
const detailMounted = vi.fn()

// Mounting the sheet would drag in react-hook-form, the sports catalog and the
// stat catalog for a component whose own behaviour is tested elsewhere.
vi.mock("../MatchEntrySheet/MatchEntrySheet", () => {
    function SheetStub() {
        useEffect(() => {
            sheetMounted()
        }, [])
        return <div data-testid="sheet" />
    }
    return { default: SheetStub }
})

vi.mock("../MatchDetailModal/MatchDetailModal", () => {
    function DetailStub({ entry }: { entry: MatchEntry }) {
        useEffect(() => {
            detailMounted()
        }, [])
        return <div data-testid="detail">Reading {entry.id}</div>
    }
    return { default: DetailStub }
})

vi.mock("@/shared/services/navigation.service", () => ({
    useNavigation: () => ({ toMatchDiary: () => "/matches" }),
}))

const publicProfile = vi.fn(() => null as unknown)

vi.mock("@/features/profile/context/PublicProfileContext", () => ({
    usePublicProfile: () => publicProfile(),
}))

const authState = {
    user: { id: "user-1", role: "player" },
    actorType: "user",
}

vi.mock("@/store/auth.store", () => ({
    useAuthStore: (selector: (s: unknown) => unknown) => selector(authState),
}))

const playerSummary = vi.fn()
const upcoming = vi.fn()
const matches = vi.fn()

vi.mock("../../hooks/useMatchDiary", () => ({
    usePlayerMatchSummary: (...args: unknown[]) => playerSummary(...args),
    useUpcomingMatches: (...args: unknown[]) => upcoming(...args),
    useMatches: (...args: unknown[]) => matches(...args),
}))

// ── Fixtures ──────────────────────────────────────────────────

const SUMMARY: PlayerMatchSummary = {
    ...makeSummary({
        total_matches: 12,
        wins: 7,
        draws: 2,
        losses: 3,
        minutes_total: 1870,
        average_rating: 3.8,
        form: [4, 3, null, 5, 4, 3, 4, null, 5, 4],
        stats: [{ ...logged("Goals", 14), total: 14, entries_count: 9, zero_count: 3 }],
    }),
    username: "riya",
    current_streak_weeks: 4,
    longest_streak_weeks: 6,
    is_owner: false,
}

const ENTRY: MatchEntry = makeEntry({
    id: "m1",
    date: "2026-08-09",
    team_name: "",
    team_display: "",
    notes: "Best game of the season",
    self_rating: 4,
})

const FIXTURE: UpcomingMatch = makeUpcoming({
    id: "m2",
    date: "2099-09-01",
    kickoff_time: "15:00:00",
    opponent_name: "Northgate United",
})

/** Wires the three hooks for one scenario. */
const setup = (options: {
    summary?: PlayerMatchSummary | null
    pending?: boolean
    entries?: MatchEntry[]
    fixtures?: UpcomingMatch[]
}) => {
    playerSummary.mockReturnValue({
        data: options.summary ?? undefined,
        isPending: options.pending ?? false,
    })
    upcoming.mockReturnValue({
        data: { count: options.fixtures?.length ?? 0, results: options.fixtures ?? [] },
        isPending: false,
    })
    matches.mockReturnValue({
        data: {
            pages: [
                {
                    count: options.entries?.length ?? 0,
                    limit: 20,
                    offset: 0,
                    results: options.entries ?? [],
                },
            ],
            pageParams: [0],
        },
    })
}

afterEach(() => {
    cleanup()
    publicProfile.mockReturnValue(null)
    authState.user = { id: "user-1", role: "player" }
    authState.actorType = "user"
    playerSummary.mockReset()
    upcoming.mockReset()
    matches.mockReset()
    sheetMounted.mockClear()
    detailMounted.mockClear()
})

// ── Visitor ───────────────────────────────────────────────────

describe("a visitor", () => {
    it("sees nothing at all when the showcase is off", () => {
        // A 404 lands as "settled, no data" — see retryMatchDiaryQuery.
        setup({ summary: null })

        const { container } = render(
            <MatchDiarySection username="riya" isOwn={false} />
        )

        expect(container.innerHTML).toBe("")
    })

    it("sees nothing while the request is still in flight", () => {
        // Never a heading that might vanish a moment later.
        setup({ summary: null, pending: true })

        const { container } = render(
            <MatchDiarySection username="riya" isOwn={false} />
        )

        expect(container.innerHTML).toBe("")
    })

    it("sees the totals when the showcase is on", () => {
        setup({ summary: SUMMARY })

        render(<MatchDiarySection username="riya" isOwn={false} />)

        expect(screen.getByText("Match diary")).toBeTruthy()
        expect(screen.getByText(/12/)).toBeTruthy()
        // The streak is what a visiting coach reads this for.
        expect(screen.getByText(/Active 4 weeks running/)).toBeTruthy()
    })

    it("never sees an entry, and never sees the form chart", () => {
        // The hooks are disabled for a visitor, but pretend they returned
        // anyway: the render must not depend on that for its privacy.
        setup({ summary: SUMMARY, entries: [ENTRY], fixtures: [FIXTURE] })

        render(<MatchDiarySection username="riya" isOwn={false} />)

        expect(screen.queryByText(/Riverside FC/)).toBeNull()
        expect(screen.queryByText(/Northgate United/)).toBeNull()
        expect(screen.queryByText(/Best game of the season/)).toBeNull()
        // `form` is ten individual self-ratings, not an aggregate.
        expect(screen.queryByText(/^Form/)).toBeNull()
        // And no way into the owner's own diary.
        expect(screen.queryByText(/View all matches/)).toBeNull()
        expect(screen.queryByText(/Log a match/)).toBeNull()
    })

    it("never asks for the summary when the profile says it is hidden", () => {
        // `match_summary_visible: false` on the profile payload: the request
        // would only be a 404 in the console and in Sentry.
        setup({ summary: null })

        const { container } = render(
            <MatchDiarySection username="riya" isOwn={false} visible={false} />
        )

        expect(container.innerHTML).toBe("")
        const options = playerSummary.mock.calls.at(-1)?.[2] as { enabled?: boolean }
        expect(options.enabled).toBe(false)
    })

    it("asks when the profile says it is visible, or does not say", () => {
        setup({ summary: SUMMARY })

        render(<MatchDiarySection username="riya" isOwn={false} visible />)
        expect((playerSummary.mock.calls.at(-1)?.[2] as { enabled?: boolean }).enabled).toBe(true)

        render(<MatchDiarySection username="riya" isOwn={false} />)
        expect((playerSummary.mock.calls.at(-1)?.[2] as { enabled?: boolean }).enabled).toBe(true)
    })

    it("sees nothing on the logged-out profile, whatever the cache holds", () => {
        publicProfile.mockReturnValue({ displayName: "Riya" })
        setup({ summary: SUMMARY })

        const { container } = render(
            <MatchDiarySection username="riya" isOwn={false} />
        )

        expect(container.innerHTML).toBe("")
    })
})

// ── Owner ─────────────────────────────────────────────────────

describe("the owner", () => {
    it("gets the card, the next fixture, their recent matches and both ways in", () => {
        setup({ summary: SUMMARY, entries: [ENTRY], fixtures: [FIXTURE] })

        render(<MatchDiarySection username="riya" isOwn />)

        expect(screen.getByText(/Active 4 weeks running/)).toBeTruthy()
        expect(screen.getByText("Up next")).toBeTruthy()
        expect(screen.getByText(/Northgate United/)).toBeTruthy()
        expect(screen.getByText("vs Riverside FC")).toBeTruthy()
        expect(screen.getByText(/^Form · last 10/)).toBeTruthy()
        expect(screen.getByText(/View all matches/)).toBeTruthy()
        expect(screen.getByText(/Log a match/)).toBeTruthy()
    })

    it("shows the next fixture with a crest beside each name, then its countdown", () => {
        setup({
            summary: SUMMARY,
            entries: [ENTRY],
            fixtures: [{ ...FIXTURE, team_display: "Kochi United", team_name: "Kochi United" }],
        })

        render(<MatchDiarySection username="riya" isOwn />)

        const row = screen.getByText("Up next").closest("button") as HTMLElement
        expect(row.querySelector('svg[data-crest="mine"]')?.textContent).toBe("KU")
        expect(row.querySelector('svg[data-crest="opponent"]')?.textContent).toBe("NU")
        expect(within(row).getByText("Kochi United")).toBeTruthy()
        expect(within(row).getByText("Northgate United")).toBeTruthy()
        // The countdown (or the day) still follows the names.
        expect(within(row).getByText(/^· /)).toBeTruthy()
        expect(row.querySelector('[data-icon="mdi:chevron-right"]')).toBeTruthy()
    })

    it("asks for played matches only, so a fixture never shows twice", () => {
        setup({ summary: SUMMARY, entries: [ENTRY], fixtures: [FIXTURE] })

        render(<MatchDiarySection username="riya" isOwn />)

        expect(matches.mock.calls[0][0]).toEqual({ status: "played" })
        expect(screen.getAllByText(/Northgate United/)).toHaveLength(1)
    })

    it("shows a recent row as the score, who played, the day and what I did", () => {
        setup({
            summary: SUMMARY,
            entries: [
                {
                    ...ENTRY,
                    competition_name: "District League",
                    highlights: ["player_of_match"],
                    stats: [logged("Goals", 2)],
                },
            ],
        })

        render(<MatchDiarySection username="riya" isOwn />)

        expect(screen.getByRole("img", { name: "Won 3–1" }).textContent).toBe("3–1W")
        expect(screen.getByText("vs Riverside FC")).toBeTruthy()
        expect(screen.getByText(/^9 Aug.* · District League$/)).toBeTruthy()
        expect(screen.getByText("MOTM")).toBeTruthy()
        expect(screen.getByRole("img", { name: "2 goals" })).toBeTruthy()
    })

    it("opens a recent row as a read, not as the edit form", () => {
        setup({ summary: SUMMARY, entries: [ENTRY] })

        render(<MatchDiarySection username="riya" isOwn />)
        fireEvent.click(screen.getByRole("button", { name: /Riverside FC/ }))

        expect(screen.getByText("Reading m1")).toBeTruthy()
        expect(screen.queryByTestId("sheet")).toBeNull()
    })

    it("shows an error and a retry when the summary fails for a real reason", () => {
        const refetch = vi.fn()
        const failure = new AxiosError("Server error")
        failure.response = { status: 500 } as AxiosResponse
        setup({})
        playerSummary.mockReturnValue({
            data: undefined,
            isPending: false,
            isError: true,
            error: failure,
            refetch,
        })

        render(<MatchDiarySection username="riya" isOwn />)

        // They may well have a diary. An invitation to start one would be wrong.
        expect(screen.queryByText(/build a season record/i)).toBeNull()
        expect(screen.getByRole("alert")).toBeTruthy()

        fireEvent.click(screen.getByRole("button", { name: "Retry" }))
        expect(refetch).toHaveBeenCalled()
    })

    it("still invites them on a 404, which only means there is no summary yet", () => {
        const notFound = new AxiosError("Not found")
        notFound.response = { status: 404 } as AxiosResponse
        setup({})
        playerSummary.mockReturnValue({
            data: undefined,
            isPending: false,
            isError: true,
            error: notFound,
            refetch: vi.fn(),
        })

        render(<MatchDiarySection username="riya" isOwn />)

        expect(screen.getByText(/build a season record/i)).toBeTruthy()
    })

    it("gets a one-line invitation, not an empty card, with nothing logged", () => {
        setup({ summary: { ...SUMMARY, total_matches: 0, stats: [], form: [] } })

        render(<MatchDiarySection username="riya" isOwn />)

        expect(screen.getByText(/build a season record/i)).toBeTruthy()
        // No heading, no card, no "View all" pointing at an empty diary.
        expect(screen.queryByText("Match diary")).toBeNull()
        expect(screen.queryByText(/View all matches/)).toBeNull()
    })

    it("keeps the section when the only thing logged is a fixture", () => {
        setup({
            summary: { ...SUMMARY, total_matches: 0, stats: [], form: [] },
            fixtures: [FIXTURE],
        })

        render(<MatchDiarySection username="riya" isOwn />)

        expect(screen.getByText("Up next")).toBeTruthy()
        expect(screen.queryByText(/build a season record/i)).toBeNull()
    })

    it("is read-only while acting as an organization", () => {
        // The endpoints refuse an org actor, so the profile must not offer the
        // controls that would call them.
        authState.actorType = "organization"
        setup({ summary: SUMMARY, entries: [ENTRY] })

        render(<MatchDiarySection username="riya" isOwn />)

        expect(screen.getByText("Match diary")).toBeTruthy()
        expect(screen.queryByText(/Log a match/)).toBeNull()
        expect(screen.queryByText(/Riverside FC/)).toBeNull()
    })

    it("renders nothing for a coach — they have no diary", () => {
        authState.user = { id: "user-1", role: "coach" }
        // The endpoint 404s on the role check.
        setup({ summary: null })

        const { container } = render(
            <MatchDiarySection username="riya" isOwn />
        )

        expect(container.innerHTML).toBe("")
    })
})

// ── Open overlays ─────────────────────────────────────────────

describe("an open overlay", () => {
    // A new element every time: React skips a rerender handed the same one, and
    // the section would never read the query state a test has just changed.
    const section = () => <MatchDiarySection username="riya" isOwn />

    /** What the hook returns once a refetch has failed: cached data stays. */
    const refetchFails = (data?: PlayerMatchSummary) => {
        const failure = new AxiosError("Server error")
        failure.response = { status: 500 } as AxiosResponse
        playerSummary.mockReturnValue({
            data,
            isPending: false,
            isError: true,
            error: failure,
            refetch: vi.fn(),
        })
    }

    it("keeps the section and the sheet when a background refetch fails", () => {
        setup({ summary: SUMMARY, entries: [ENTRY] })
        const { rerender } = render(section())
        fireEvent.click(screen.getByRole("button", { name: /Log a match/ }))

        refetchFails(SUMMARY)
        rerender(section())

        expect(screen.queryByRole("alert")).toBeNull()
        expect(screen.getByText(/Active 4 weeks running/)).toBeTruthy()
        expect(screen.getByTestId("sheet")).toBeTruthy()
        expect(sheetMounted).toHaveBeenCalledTimes(1)
    })

    it("keeps the detail modal when a background refetch fails", () => {
        setup({ summary: SUMMARY, entries: [ENTRY] })
        const { rerender } = render(section())
        fireEvent.click(screen.getByRole("button", { name: /Riverside FC/ }))

        refetchFails(SUMMARY)
        rerender(section())

        expect(screen.queryByRole("alert")).toBeNull()
        expect(screen.getByText("Reading m1")).toBeTruthy()
        expect(detailMounted).toHaveBeenCalledTimes(1)
    })

    it("survives the section going to the error state and the skeleton", () => {
        setup({ summary: SUMMARY, entries: [ENTRY] })
        const { rerender } = render(section())
        fireEvent.click(screen.getByRole("button", { name: /Log a match/ }))

        // Nothing cached, so this one really is the error state.
        refetchFails(undefined)
        rerender(section())
        expect(screen.getByRole("alert")).toBeTruthy()

        playerSummary.mockReturnValue({ data: undefined, isPending: true })
        rerender(section())
        expect(screen.queryByRole("alert")).toBeNull()

        expect(screen.getByTestId("sheet")).toBeTruthy()
        expect(sheetMounted).toHaveBeenCalledTimes(1)
    })

    it("does not remount the sheet when a first match replaces the invitation", () => {
        setup({ summary: { ...SUMMARY, total_matches: 0, stats: [], form: [] } })
        const { rerender } = render(section())
        fireEvent.click(screen.getByRole("button", { name: /build a season record/i }))

        expect(sheetMounted).toHaveBeenCalledTimes(1)

        // The save has landed and the summary refetched, with the sheet still up.
        setup({ summary: SUMMARY, entries: [ENTRY] })
        rerender(section())

        expect(screen.queryByText(/build a season record/i)).toBeNull()
        expect(screen.getByText("Match diary")).toBeTruthy()
        expect(screen.getAllByTestId("sheet")).toHaveLength(1)
        expect(sheetMounted).toHaveBeenCalledTimes(1)
    })
})
