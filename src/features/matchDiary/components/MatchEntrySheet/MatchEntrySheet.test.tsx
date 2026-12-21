// @vitest-environment jsdom

/**
 * MatchEntrySheet: logging a match, putting a result on a fixture, and never
 * losing what somebody typed.
 *
 * Only the API calls are mocked. The hooks, the query cache, the draft and the
 * queue are the real ones, because the promises made here (one entry per match,
 * nothing lost offline) are about how those work together.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { matchDiaryKeys } from "../../hooks/useMatchDiary"
import { DETAILS_OPEN_KEY } from "../../store/detailsOpen"
import { NEW_MATCH, draftKey, readDraft } from "../../store/matchDraft"
import { useMatchOutboxStore } from "../../store/matchOutbox.store"
import { useMatchShareStore } from "../../store/matchShare.store"
import {
    CRICKET,
    CRICKET_STATS,
    FOOTBALL,
    FOOTBALL_STATS,
    httpError,
    logged,
    makeEntry,
    makeOldEntry,
    makeUpcoming,
    networkError,
} from "../../testing"
import {
    GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE,
    GOALS_OVER_SCORE_MESSAGE,
    emptyMatchEntryForm,
    todayIso,
    type MatchEntry,
    type MatchFormat,
} from "../../types"
import MatchEntrySheet from "./MatchEntrySheet"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))
vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn() }),
    usePathname: () => "/matches",
}))

const { showToast, api, plan, sportsState } = vi.hoisted(() => ({
    showToast: vi.fn(),
    api: { create: vi.fn(), update: vi.fn(), fetch: vi.fn(), upload: vi.fn() },
    plan: { features: [] as object[], plans_live: true },
    sportsState: { loading: false, cricket: false, career: [] as object[] },
}))

vi.mock("@/shared/components/ui/Toast/Toast", () => ({
    useToast: () => ({ show: showToast }),
}))

vi.mock("../../services/matches.api", async (original) => ({
    ...(await original<typeof import("../../services/matches.api")>()),
    createMatchApi: api.create,
    updateMatchApi: api.update,
    fetchMatchApi: api.fetch,
    fetchMatchStatFieldsApi: (sportId: string) =>
        Promise.resolve(sportId === CRICKET.id ? CRICKET_STATS : FOOTBALL_STATS),
}))

vi.mock("../../services/matchPhoto.service", () => ({
    validateMatchPhoto: () => null,
    uploadMatchPhoto: api.upload,
}))

vi.mock("@/features/plans/hooks/usePlans", async (original) => ({
    ...(await original<typeof import("@/features/plans/hooks/usePlans")>()),
    useEntitlements: () => ({ data: plan }),
}))

vi.mock("@/features/career/hooks/useCareerQueries", () => ({
    useUserCareer: () => ({ data: { results: sportsState.career } }),
}))

vi.mock("@/features/profile/hooks/useSportsQueries", () => {
    const playing = (sport: { id: string; name: string }, primary: boolean) => ({
        id: `us-${sport.id}`,
        sport,
        is_primary: primary,
        experience_level: "amateur",
        positions: primary ? [{ position: "Striker", is_primary: true }] : [],
        attributes: [],
    })
    return {
        useSportsList: () => ({
            data: [
                { ...FOOTBALL, positions: [{ id: "pos-st", name: "Striker" }], attributes: [] },
                { ...CRICKET, positions: [], attributes: [] },
            ],
            isLoading: sportsState.loading,
        }),
        // One sport, like most players: the sport field isn't drawn at all.
        useMyUserSports: () => ({
            data: [playing(sportsState.cricket ? CRICKET : FOOTBALL, true)],
            isLoading: false,
        }),
    }
})

/**
 * The two names on the match-up card. Each is a button that opens a picker
 * sheet; its label says what is set ("Opponent, Riverside FC") or asks for it.
 */
const TEAM_BUTTON = /^(Choose your team|Your team, )/
const OPPONENT_BUTTON = /^(Add opponent|Opponent, )/

const USER = "user-1"
let qc: QueryClient

beforeEach(() => {
    localStorage.clear()
    useMatchOutboxStore.setState({ items: [] })
    useMatchShareStore.setState({ target: null })
    useAuthStore.setState({ user: { id: USER } as never, isAuthenticated: true })
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    plan.features = []
    plan.plans_live = true
    sportsState.loading = false
    sportsState.cricket = false
    sportsState.career = []
    api.create.mockReset().mockImplementation(async () => makeEntry({ id: "saved-1" }))
    api.update.mockReset().mockImplementation(async () => makeEntry({ id: "fixture-1" }))
    api.fetch.mockReset().mockResolvedValue(null)
    api.upload.mockReset()
    showToast.mockClear()
})

afterEach(async () => {
    cleanup()
    // jsdom keeps one history for the whole file. Let a pop still in flight land,
    // then wipe the entry we are left on so the next test starts at depth 0.
    await new Promise((resolve) => setTimeout(resolve, 20))
    window.history.replaceState(null, "")
})

/** The diary already holds these, which is where the team chips come from. */
const seedDiary = (entries: MatchEntry[]) =>
    qc.setQueryData([...matchDiaryKeys.lists(), "seed"], {
        pages: [{ count: entries.length, limit: 20, offset: 0, results: entries }],
        pageParams: [0],
    })

const open = async (props: Partial<Parameters<typeof MatchEntrySheet>[0]> = {}) => {
    const onClose = vi.fn()
    const view = render(
        <QueryClientProvider client={qc}>
            <MatchEntrySheet onClose={onClose} {...props} />
        </QueryClientProvider>
    )
    if (!sportsState.loading && props.fixture === undefined) {
        await screen.findByLabelText(/^(My goals|Runs scored)/)
    }
    return { onClose, ...view }
}

const tap = (name: string | RegExp, times = 1) => {
    for (let i = 0; i < times; i += 1) fireEvent.click(screen.getByRole("button", { name }))
}
const type = (label: string | RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
const valueOf = (label: string | RegExp) =>
    (screen.getByLabelText(label) as HTMLInputElement).value
const saveButton = (name = "Save match") =>
    screen.getByRole("button", { name }) as HTMLButtonElement
const openDetails = () => tap("More details")
const chip = (group: string, name: string) =>
    within(screen.getByRole("group", { name: group })).getByRole("button", { name })

const teamButton = () => screen.getByRole("button", { name: TEAM_BUTTON })
const opponentButton = () => screen.getByRole("button", { name: OPPONENT_BUTTON })
/** What the card says about the opponent: "Opponent, Riverside FC", or "Add opponent". */
const opponentShown = () => opponentButton().getAttribute("aria-label")

/** A picker sheet has closed: it gives its history entry back on the way. */
const pickerGone = (name: "Your team" | "Opponent") =>
    waitFor(() => expect(screen.queryByRole("dialog", { name })).toBeNull())

/** Open a picker from its name on the card. */
const openPicker = async (name: "Your team" | "Opponent") => {
    fireEvent.click(name === "Your team" ? teamButton() : opponentButton())
    return screen.findByRole("dialog", { name })
}

/** The opponent, the way a player gives it: tap the name, type, Enter. */
const setOpponent = async (name: string) => {
    const sheet = await openPicker("Opponent")
    const input = within(sheet).getByRole("textbox", { name: "Who did you play?" })
    fireEvent.change(input, { target: { value: name } })
    fireEvent.keyDown(input, { key: "Enter" })
    await pickerGone("Opponent")
}

/** A team typed in the "Your team" picker. */
const setTeam = async (name: string) => {
    const sheet = await openPicker("Your team")
    const input = within(sheet).getByRole("textbox", { name: "Type a team name" })
    fireEvent.change(input, { target: { value: name } })
    fireEvent.keyDown(input, { key: "Enter" })
    await pickerGone("Your team")
}

// ── The short part ────────────────────────────────────────────

describe("logging a played match", () => {
    it("takes a few taps, and sends only what was filled in", async () => {
        const { onClose } = await open()

        await setOpponent("Riverside FC")
        // Three, not two: two goals and an assist need three team goals.
        tap("One more for Your team", 3)
        tap("One more Goals", 2)
        tap("One more Assists")
        tap("Save match")

        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        const payload = api.create.mock.calls[0][0]
        expect(payload).toMatchObject({
            sport: FOOTBALL.id,
            status: "played",
            date: todayIso(),
            opponent_name: "Riverside FC",
            // The first tap filled the other side in with a 0.
            team_score: 3,
            opponent_score: 0,
            decided_on_penalties: false,
            // From the player's main position, untouched.
            position: "pos-st",
        })
        expect(payload.client_ref).toMatch(/^[0-9a-f-]{36}$/)
        // The score says who won; the server works the result out.
        expect(payload).not.toHaveProperty("result")
        // A blank is not a zero.
        expect(payload.stats).toEqual([
            { stat_field_id: "stat-goals", value: 2 },
            { stat_field_id: "stat-assists", value: 1 },
        ])
        // Nothing was said about photos, so the key is left out.
        expect(payload).not.toHaveProperty("photos")

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })

    it("says so, with Share it on the toast", async () => {
        await open()
        tap("One more for Your team")
        tap("Save match")

        await waitFor(() => expect(showToast).toHaveBeenCalledTimes(1))
        const toast = showToast.mock.calls[0][0]
        expect(toast).toMatchObject({ title: "Match logged", variant: "success" })
        expect(toast.action.label).toBe("Share it")

        act(() => toast.action.onClick())
        expect(useMatchShareStore.getState().target).toMatchObject({
            kind: "match",
            matchId: "saved-1",
        })
    })

    it("can't be saved without a score, and says why", async () => {
        await open()
        expect(saveButton().disabled).toBe(true)
        expect(screen.getByText("Add the score to save")).toBeTruthy()

        tap("One more for Your team")
        expect(saveButton().disabled).toBe(false)
        expect(screen.queryByText("Add the score to save")).toBeNull()
    })

    it("stops at the player's own goals being more than the team's", async () => {
        await open()
        tap("One more for Your team")
        // The + stops at the team's score, so it takes typing to go over it.
        type(/^My goals/, "2")

        expect(await screen.findByText(GOALS_OVER_SCORE_MESSAGE)).toBeTruthy()
        tap("Save match")
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 30))
        })
        expect(api.create).not.toHaveBeenCalled()

        tap("One more for Your team")
        expect(screen.queryByText(GOALS_OVER_SCORE_MESSAGE)).toBeNull()
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
    })

    it("refuses a date in the future", async () => {
        await open()
        type("Date", "2099-01-01")
        tap("One more for Your team")
        tap("Save match")

        expect(await screen.findByText(/switch to Upcoming/i)).toBeTruthy()
        expect(api.create).not.toHaveBeenCalled()
        expect((screen.getByLabelText(/^My goals/) as HTMLInputElement).disabled).toBe(false)
    })

    it("keeps everything on screen when the server refuses it", async () => {
        api.create.mockRejectedValueOnce(httpError(400, { message: "That date is too old." }))
        const { onClose } = await open()

        await setOpponent("Riverside FC")
        tap("One more for Your team", 3)
        tap("Save match")

        expect((await screen.findByText("That date is too old.")).closest("[role=alert]")).toBeTruthy()
        expect(onClose).not.toHaveBeenCalled()
        expect(opponentShown()).toBe("Opponent, Riverside FC")
        expect(valueOf("Your team goals")).toBe("3")
        expect(saveButton().disabled).toBe(false)
        // The player can fix this one, so it is not put in the queue.
        expect(useMatchOutboxStore.getState().items).toEqual([])
    })
})

describe("goals and assists share the team's score", () => {
    const plus = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement
    const ALL_THREE = "That's all 3 of your team's goals."

    it("stops both + buttons once they add up to the score, and says so", async () => {
        await open()
        tap("One more for Your team", 3)
        tap("One more for Opponent")
        tap("One more Goals", 2)
        expect(plus("One more Assists").disabled).toBe(false)
        tap("One more Assists")

        expect(plus("One more Goals").disabled).toBe(true)
        expect(plus("One more Assists").disabled).toBe(true)
        const note = screen.getByText(ALL_THREE)
        expect(plus("One more Goals").getAttribute("aria-describedby")).toBe(note.id)
        // A fact, not an error, and − is never stopped by it.
        expect(note.closest("[role=alert]")).toBeNull()
        expect(plus("One less Goals").disabled).toBe(false)
        expect(valueOf(/^My goals/)).toBe("2")
        expect(valueOf(/^My assists/)).toBe("1")
    })

    it("says it once, about the only goal, for a 1–0", async () => {
        await open()
        tap("One more for Your team")
        tap("One more Assists")
        expect(screen.getByText("That's your team's only goal.")).toBeTruthy()
        expect(plus("One more Goals").disabled).toBe(true)
    })

    it("shows the error and blocks the save when the score is lowered under them", async () => {
        await open()
        tap("One more for Your team", 3)
        tap("One more for Opponent")
        tap("One more Goals", 2)
        tap("One more Assists")
        // The score's − is never stopped: the player may be fixing the score.
        const minus = plus("One less for Your team")
        expect(minus.disabled).toBe(false)
        fireEvent.click(minus)

        expect(await screen.findByText(GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE)).toBeTruthy()
        expect(screen.queryByText(GOALS_OVER_SCORE_MESSAGE)).toBeNull()
        expect(screen.queryByText(ALL_THREE)).toBeNull()
        tap("Save match")
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 30))
        })
        expect(api.create).not.toHaveBeenCalled()

        tap("One less Assists")
        expect(screen.queryByText(GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE)).toBeNull()
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({ team_score: 2, opponent_score: 1 })
    })

    it("shows the goals message alone when the goals are over by themselves", async () => {
        await open()
        tap("One more for Your team")
        type(/^My goals/, "2")
        type(/^My assists/, "1")

        expect(await screen.findByText(GOALS_OVER_SCORE_MESSAGE)).toBeTruthy()
        expect(screen.queryByText(GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE)).toBeNull()
    })

    it("never clamps what is typed", async () => {
        await open()
        tap("One more for Your team")
        type(/^My assists/, "12")
        expect(valueOf(/^My assists/)).toBe("12")
        expect(await screen.findByText(GOALS_AND_ASSISTS_OVER_SCORE_MESSAGE)).toBeTruthy()
    })

    it("has no limit before there is a score", async () => {
        await open()
        tap("One more Goals", 4)
        tap("One more Assists", 4)
        expect(valueOf(/^My goals/)).toBe("4")
        expect(valueOf(/^My assists/)).toBe("4")
        expect(plus("One more Goals").disabled).toBe(false)
        expect(plus("One more Assists").disabled).toBe(false)
    })

    it("leaves the other stats under More details without a cap", async () => {
        await open()
        tap("One more for Your team")
        tap("One more Goals")
        openDetails()
        tap(/^Add more/)
        tap("One more Shots on target", 3)
        expect(valueOf(/^Shots on target/)).toBe("3")
        expect(plus("One more Shots on target").disabled).toBe(false)
    })
})

describe("the score", () => {
    const pill = (text: string) => screen.queryByText(text)

    it("says the result as it is tapped in", async () => {
        await open()
        tap("One more for Your team")
        expect(pill("Win")).toBeTruthy()
        tap("One more for Opponent")
        expect(pill("Draw")).toBeTruthy()
        tap("One more for Opponent")
        expect(pill("Loss")).toBeTruthy()
    })

    it("names both sides once they are known", async () => {
        await open()
        await setTeam("Kochi United")
        await setOpponent("Riverside FC")
        expect(screen.getByRole("button", { name: "One more for Kochi United" })).toBeTruthy()
        expect(screen.getByRole("button", { name: "One more for Riverside FC" })).toBeTruthy()
    })

    it("asks about penalties only when it is level, and sends the shootout", async () => {
        await open()
        tap("One more for Your team")
        expect(screen.queryByRole("switch", { name: "Decided on penalties?" })).toBeNull()

        tap("One more for Opponent")
        fireEvent.click(screen.getByRole("switch", { name: "Decided on penalties?" }))
        tap("One more for Your team, penalties", 4)
        tap("One more for Opponent, penalties", 3)
        expect(pill("Won on pens")).toBeTruthy()

        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            team_score: 1,
            opponent_score: 1,
            decided_on_penalties: true,
            team_penalties: 4,
            opponent_penalties: 3,
        })
    })

    it("drops the shootout when the score stops being level", async () => {
        await open()
        tap("One more for Your team")
        tap("One more for Opponent")
        fireEvent.click(screen.getByRole("switch", { name: "Decided on penalties?" }))
        tap("One more for Your team, penalties", 4)
        tap("One more for Your team")

        expect(pill("Win")).toBeTruthy()
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            decided_on_penalties: false,
            team_penalties: null,
            opponent_penalties: null,
        })
    })

    it("refuses a shootout nobody won", async () => {
        await open()
        tap("One more for Your team")
        tap("One more for Opponent")
        fireEvent.click(screen.getByRole("switch", { name: "Decided on penalties?" }))
        tap("One more for Your team, penalties", 4)
        tap("One more for Opponent, penalties", 4)
        tap("Save match")

        expect(await screen.findByText(/A penalty shootout has a winner/)).toBeTruthy()
        expect(api.create).not.toHaveBeenCalled()
    })
})

describe("a sport that keeps no score", () => {
    it("asks who won instead, and leads with its own stats", async () => {
        sportsState.cricket = true
        await open()

        await waitFor(() => expect(screen.queryByText("Score")).toBeNull())
        fireEvent.click(screen.getByRole("radio", { name: "Won" }))
        tap("One more Runs scored")
        tap("Save match")

        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            sport: CRICKET.id,
            result: "win",
            team_score: null,
            stats: [{ stat_field_id: "stat-runs", value: 1 }],
        })
    })
})

// ── The team ──────────────────────────────────────────────────

describe("the team", () => {
    const stint = {
        id: "career-1",
        title: "Striker",
        organization_name: "Riverbank FC",
        sport: FOOTBALL,
        start_date: "2020-01-01",
        end_date: null,
        is_current: true,
        verification_status: "verified",
    }
    const row = (sheet: HTMLElement, name: string) =>
        within(sheet).getByRole("button", { name })

    // STALE (was "opens on the last team, with the player's clubs beside it", on
    // the chips): the same promise, read in the picker.
    it("opens on the last team, with the player's clubs in the picker", async () => {
        seedDiary([makeEntry({ team_name: "Kochi United", team_display: "Kochi United" })])
        sportsState.career = [stint]
        await open()
        expect(teamButton().getAttribute("aria-label")).toBe("Your team, Kochi United")

        const sheet = await openPicker("Your team")
        expect(within(sheet).getByRole("region", { name: "Your clubs" })).toBeTruthy()
        expect(row(sheet, "Riverbank FC").getAttribute("aria-pressed")).toBe("false")
        expect(
            within(within(sheet).getByRole("region", { name: "Recent teams" })).getByRole(
                "button",
                { name: "Kochi United" }
            ).getAttribute("aria-pressed")
        ).toBe("true")
        fireEvent.click(within(sheet).getByRole("button", { name: "Close" }))
        await pickerGone("Your team")

        tap("One more for Kochi United")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            team_name: "Kochi United",
            career_entry: null,
        })
    })

    // STALE (was a tap on the "Riverbank FC" chip).
    it("sends the club from the career rather than its name, and clears a typed team", async () => {
        seedDiary([makeEntry({ team_name: "Kochi United", team_display: "Kochi United" })])
        sportsState.career = [stint]
        await open()

        fireEvent.click(row(await openPicker("Your team"), "Riverbank FC"))
        await pickerGone("Your team")
        tap("One more for Riverbank FC")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            team_name: "",
            career_entry: "career-1",
        })
    })

    // STALE (was "+ Other team" and an input in the quick section).
    it("takes any other team typed in, and unlinks the club", async () => {
        sportsState.career = [stint]
        await open()
        fireEvent.click(row(await openPicker("Your team"), "Riverbank FC"))
        await pickerGone("Your team")

        const sheet = await openPicker("Your team")
        fireEvent.change(within(sheet).getByRole("textbox", { name: "Type a team name" }), {
            target: { value: "Kerala Blasters Youth" },
        })
        fireEvent.click(row(sheet, "Use ‘Kerala Blasters Youth’"))
        await pickerGone("Your team")

        tap("One more for Kerala Blasters Youth")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            team_name: "Kerala Blasters Youth",
            career_entry: null,
        })
    })

    it("clears both with No team", async () => {
        sportsState.career = [stint]
        await open()
        fireEvent.click(row(await openPicker("Your team"), "Riverbank FC"))
        await pickerGone("Your team")

        fireEvent.click(row(await openPicker("Your team"), "No team"))
        await pickerGone("Your team")
        expect(teamButton().getAttribute("aria-label")).toBe("Choose your team")

        tap("One more for Your team")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({ team_name: "", career_entry: null })
    })

    it("narrows the list as the player types", async () => {
        seedDiary([makeEntry({ team_name: "Kochi United", team_display: "Kochi United" })])
        sportsState.career = [stint]
        await open()

        const sheet = await openPicker("Your team")
        fireEvent.change(within(sheet).getByRole("textbox", { name: "Type a team name" }), {
            target: { value: "RIVER" },
        })
        expect(row(sheet, "Riverbank FC")).toBeTruthy()
        expect(within(sheet).queryByRole("button", { name: "Kochi United" })).toBeNull()
    })

    it("says where clubs come from when there are none", async () => {
        await open()
        const sheet = await openPicker("Your team")
        expect(
            within(sheet).getByText("Add your clubs to your career to pick them here")
        ).toBeTruthy()
        expect(within(sheet).queryByRole("button", { name: "No team" })).toBeNull()
    })

    it("gives focus back to the name it was opened from", async () => {
        sportsState.career = [stint]
        await open()
        fireEvent.click(row(await openPicker("Your team"), "Riverbank FC"))
        await pickerGone("Your team")
        expect(document.activeElement).toBe(teamButton())
    })

    it("closes on Esc without asking about the match under it", async () => {
        const { onClose } = await open()
        await setOpponent("Riverside FC")
        await openPicker("Your team")
        fireEvent.keyDown(document, { key: "Escape" })
        await pickerGone("Your team")
        expect(screen.queryByRole("alertdialog")).toBeNull()
        expect(onClose).not.toHaveBeenCalled()
    })
})

describe("the opponent", () => {
    it("takes a name typed in, with Use", async () => {
        await open()
        expect(opponentShown()).toBe("Add opponent")
        const sheet = await openPicker("Opponent")
        const input = within(sheet).getByRole("textbox", { name: "Who did you play?" })
        // The sheet is for typing, so the keyboard comes up with it.
        expect(document.activeElement).toBe(input)
        fireEvent.change(input, { target: { value: "Malabar United" } })
        fireEvent.click(within(sheet).getByRole("button", { name: "Use ‘Malabar United’" }))
        await pickerGone("Opponent")
        expect(opponentShown()).toBe("Opponent, Malabar United")
        expect(document.activeElement).toBe(opponentButton())
    })

    it("offers the opponents played before, narrowed by what is typed", async () => {
        seedDiary([
            makeEntry({ id: "a", opponent_name: "Riverside FC" }),
            makeEntry({ id: "b", opponent_name: "Northgate United" }),
        ])
        await open()
        const sheet = await openPicker("Opponent")
        fireEvent.change(within(sheet).getByRole("textbox", { name: "Who did you play?" }), {
            target: { value: "north" },
        })
        expect(within(sheet).queryByRole("button", { name: "Riverside FC" })).toBeNull()
        fireEvent.click(within(sheet).getByRole("button", { name: "Northgate United" }))
        await pickerGone("Opponent")

        tap("One more for Northgate United")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({ opponent_name: "Northgate United" })
    })

    it("empties it with Clear", async () => {
        await open()
        await setOpponent("Riverside FC")
        fireEvent.click(
            within(await openPicker("Opponent")).getByRole("button", { name: "Clear" })
        )
        await pickerGone("Opponent")
        expect(opponentShown()).toBe("Add opponent")
    })

    it("goes to the card when a save fails on it, with the message on its side", async () => {
        // jsdom has no scrollIntoView of its own: record who was asked to scroll.
        const scrolled: Element[] = []
        const original = Element.prototype.scrollIntoView
        Element.prototype.scrollIntoView = function (this: Element) {
            scrolled.push(this)
        }
        await open()
        await setOpponent("x".repeat(151))
        tap("One more for Your team")
        tap("Save match")

        const message = await screen.findByText("Keep the opponent under 150 characters")
        const card = screen.getByRole("group", { name: "Teams and score" })
        await waitFor(() => expect(scrolled).toContain(card))
        // The errors row under the card: the left column is the team's, the
        // right one the opponent's.
        const [left, right] = Array.from(card.nextElementSibling?.children ?? [])
        expect(right.contains(message)).toBe(true)
        expect(left.textContent).toBe("")
        expect(api.create).not.toHaveBeenCalled()
        Element.prototype.scrollIntoView = original
    })
})

describe("the match-up card", () => {
    const card = () => screen.getByRole("group", { name: "Teams and score" })

    it("shows both sides with their crests, and a stepper under each", async () => {
        await open()
        expect(within(card()).getByText("My team")).toBeTruthy()
        expect(within(card()).getByText("Add opponent")).toBeTruthy()
        expect(card().querySelector('svg[data-crest="mine"]')).toBeTruthy()
        // Nobody named yet: the dashed "?" shield.
        expect(card().querySelector('svg[data-crest="empty"]')).toBeTruthy()
        expect(within(card()).getByRole("button", { name: "One more for Your team" })).toBeTruthy()
        expect(within(card()).getByRole("button", { name: "One less for Opponent" })).toBeTruthy()
    })

    it("shows a fixture's teams with no steppers, and adds them for its result", async () => {
        await open({
            fixture: makeUpcoming({ team_name: "Kochi United", team_display: "Kochi United" }),
        })
        expect(teamButton().getAttribute("aria-label")).toBe("Your team, Kochi United")
        expect(opponentShown()).toBe("Opponent, Riverside FC")
        expect(within(card()).getByText("VS")).toBeTruthy()
        expect(screen.queryByRole("button", { name: /^One more for/ })).toBeNull()

        tap("Add result")
        expect(screen.getByRole("button", { name: "One more for Kochi United" })).toBeTruthy()
    })

    it("keeps Won / Drawn / Lost under it for a sport with no score", async () => {
        sportsState.cricket = true
        await open()
        await waitFor(() =>
            expect(screen.queryByRole("button", { name: /^One more for/ })).toBeNull()
        )
        expect(card()).toBeTruthy()
        expect(screen.getByRole("radio", { name: "Won" })).toBeTruthy()
    })

    it("tags the player's side Home, Away or Neutral as More details says", async () => {
        await open()
        expect(within(card()).queryByText(/^(Home|Away|Neutral)$/)).toBeNull()
        openDetails()
        fireEvent.click(chip("Home or away", "Away"))
        expect(within(card()).getByText("Away")).toBeTruthy()
        fireEvent.click(chip("Home or away", "Away"))
        expect(within(card()).queryByText("Away")).toBeNull()
    })
})

describe("Add more stats", () => {
    // jsdom applies no media queries, so the rule itself is what is checked.
    it("is full width on a phone and on the right from 600px", async () => {
        const { readFileSync } = await import("node:fs")
        const { resolve } = await import("node:path")
        const css = readFileSync(
            resolve(
                process.cwd(),
                "src/features/matchDiary/components/MatchEntrySheet/MatchEntrySheet.module.css"
            ),
            "utf-8"
        )
        const base = css.match(/\.moreStatsBtn \{[^}]*\}/)?.[0] ?? ""
        expect(base).toContain("align-self: stretch")
        expect(base).toContain("justify-content: center")
        expect(base).toContain("min-height: 44px")
        expect(css).toMatch(
            /@media \(min-width: 600px\) \{\s*\.moreStatsBtn \{ align-self: flex-end; \}/
        )
    })
})

// ── More details ──────────────────────────────────────────────

describe("More details", () => {
    const toggle = () => screen.getByRole("button", { name: "More details" })

    it("starts closed, and is remembered once opened", async () => {
        const first = await open()
        expect(toggle().getAttribute("aria-expanded")).toBe("false")
        expect(screen.queryByLabelText(/^Competition/)).toBeNull()

        openDetails()
        expect(screen.getByLabelText(/^Competition/)).toBeTruthy()
        expect(localStorage.getItem(DETAILS_OPEN_KEY)).toBe("1")
        first.unmount()

        await open()
        expect(toggle().getAttribute("aria-expanded")).toBe("true")
        openDetails()
        expect(localStorage.getItem(DETAILS_OPEN_KEY)).toBe("0")
    })

    it("guesses a starter's minutes from the format", async () => {
        await open()
        openDetails()
        const minutesAfter = (format: string) => {
            fireEvent.click(chip("Format", format))
            return valueOf(/^Minutes played/)
        }

        fireEvent.click(chip("Did you start?", "Started"))
        expect(valueOf(/^Minutes played/)).toBe("90")
        expect(minutesAfter("7-a-side")).toBe("40")
        expect(minutesAfter("5-a-side")).toBe("40")
        expect(minutesAfter("11-a-side")).toBe("90")

        // Nobody can guess how long a substitute played.
        fireEvent.click(chip("Did you start?", "Came on"))
        expect(valueOf(/^Minutes played/)).toBe("")
    })

    it("never writes over minutes the player typed", async () => {
        await open()
        openDetails()
        type(/^Minutes played/, "63")
        fireEvent.click(chip("Did you start?", "Started"))
        fireEvent.click(chip("Format", "7-a-side"))
        expect(valueOf(/^Minutes played/)).toBe("63")
    })

    it("sends what was said there", async () => {
        await open()
        tap("One more for Your team", 2)
        tap("One more Goals")
        openDetails()
        fireEvent.click(chip("Home or away", "Away"))
        type(/^Competition/, "District League")
        fireEvent.click(screen.getByRole("switch", { name: "Captain" }))
        fireEvent.click(screen.getByRole("radio", { name: "4 out of 5" }))
        type(/^Note/, "  Pressed well.  ")
        type(/^Video link/, "youtu.be/abc")
        fireEvent.click(chip("Your goal, how", "Header"))
        type("Your goal, minute", "12")
        tap("Save match")

        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            venue_type: "away",
            competition_name: "District League",
            is_captain: true,
            self_rating: 4,
            notes: "Pressed well.",
            video_url: "https://youtu.be/abc",
            goals: [{ method: "header", minute: 12 }],
        })
    })

    it("shows the locked Pro pieces with the plan's own words", async () => {
        const locked = (key: string, message: string) => ({
            key,
            kind: "switch",
            enabled: false,
            name: key,
            message,
            upgrade: { plan: "pro" },
        })
        plan.features = [
            locked("person.match_video_link", "Video links are part of Pro."),
            locked("person.match_goal_details", "Goal details are part of Pro."),
            {
                key: "person.match_photos",
                kind: "limit",
                limit: 0,
                name: "Match photos",
                message: "Photos are part of Pro.",
                upgrade: { plan: "pro" },
            },
        ]
        await open()
        tap("One more for Your team")
        tap("One more Goals")
        openDetails()

        expect(screen.getByText("Video links are part of Pro.")).toBeTruthy()
        expect(screen.getByText("Goal details are part of Pro.")).toBeTruthy()
        expect(screen.getByText(/Photos are part of Pro\./)).toBeTruthy()
        expect(screen.getAllByRole("button", { name: "Upgrade" })).toHaveLength(3)
        expect(screen.queryByPlaceholderText("https://")).toBeNull()
        expect(screen.queryByRole("button", { name: "Add a photo" })).toBeNull()
    })

    it("has nothing locked for a plan that has it all", async () => {
        await open()
        openDetails()
        expect(screen.getByPlaceholderText("https://")).toBeTruthy()
        expect(screen.getByRole("button", { name: "Add a photo" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Upgrade" })).toBeNull()
    })
})

// ── Photos ────────────────────────────────────────────────────

describe("photos", () => {
    URL.createObjectURL = vi.fn(() => "blob:photo")
    URL.revokeObjectURL = vi.fn()

    const pick = (...names: string[]) =>
        fireEvent.change(screen.getByLabelText("Choose photos"), {
            target: { files: names.map((name) => new File(["x"], name, { type: "image/jpeg" })) },
        })
    const live = () =>
        screen.getByRole("dialog").querySelector('[aria-live="polite"]') as HTMLElement

    it("uploads while the player types, and goes with the match", async () => {
        let finish: (photo: object) => void = () => {}
        api.upload.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
        await open()
        openDetails()
        const region = live()
        expect(region.textContent).toBe("")

        pick("one.jpg")
        // The region was already there and empty, or it would announce nothing.
        expect(live()).toBe(region)
        expect(region.textContent).toBe("Uploading photo…")

        tap("One more for Your team")
        tap("Save match")
        // The save waits for it.
        expect(await screen.findByText("Finishing the photos…")).toBeTruthy()
        expect(api.create).not.toHaveBeenCalled()

        await act(async () =>
            finish({ photo_url: "https://media.test/1.jpg", photo_public_id: "p1" })
        )
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0].photos).toEqual([
            { url: "https://media.test/1.jpg", public_id: "p1" },
        ])
    })

    it("never costs the player the match when one fails", async () => {
        api.upload.mockRejectedValueOnce(new Error("That photo didn't upload."))
        await open()
        openDetails()
        pick("one.jpg")
        expect(await screen.findByText("That photo didn't upload.")).toBeTruthy()

        tap("One more for Your team")
        tap("Save match")
        await waitFor(() => expect(showToast).toHaveBeenCalled())
        expect(showToast.mock.calls[0][0]).toMatchObject({ variant: "warning" })
        expect(api.create).toHaveBeenCalledTimes(1)
    })

    it("leaves the saved photos alone unless one changes", async () => {
        const photos = [{ id: "ph-1", url: "https://media.test/1.jpg", public_id: "p1" }]
        await open({ entry: makeEntry({ photos, photo_url: photos[0].url }) })
        tap("One more for Kochi United")
        tap("Save changes")
        await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1))
        expect(api.update.mock.calls[0][1]).not.toHaveProperty("photos")
    })

    it("keeps a fixture's own photos when adding one to it", async () => {
        // "Up next" doesn't say which photos the fixture has, so they are asked for.
        api.fetch.mockResolvedValue(
            makeEntry({ photos: [{ id: "ph-1", url: "https://media.test/1.jpg", public_id: "p1" }] })
        )
        api.upload.mockResolvedValue({
            photo_url: "https://media.test/2.jpg",
            photo_public_id: "p2",
        })
        await open({ fixture: makeUpcoming(), startPlayed: true })
        openDetails()
        pick("two.jpg")
        tap("One more for Your team")
        tap("Save result")
        await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1))
        expect(api.update.mock.calls[0][1].photos).toEqual([
            { url: "https://media.test/1.jpg", public_id: "p1" },
            { url: "https://media.test/2.jpg", public_id: "p2" },
        ])
    })
})

// ── Upcoming, and adding its result ───────────────────────────

describe("a fixture", () => {
    it("is added with a date ahead, a kick-off and no score", async () => {
        api.create.mockResolvedValue(makeEntry({ status: "scheduled", result: "na" }))
        await open()
        fireEvent.click(screen.getByRole("radio", { name: "Upcoming" }))
        expect(screen.getByRole("dialog", { name: "Log a match" })).toBeTruthy()
        expect(screen.queryByText("Score")).toBeNull()

        const date = screen.getByLabelText("Date") as HTMLInputElement
        expect(date.max).toBe("")
        type("Date", "2099-01-01")
        type(/^Kick-off/, "16:30")
        tap("Add fixture")

        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        const payload = api.create.mock.calls[0][0]
        expect(payload).toMatchObject({
            status: "scheduled",
            date: "2099-01-01",
            kickoff_time: "16:30",
        })
        expect(payload).not.toHaveProperty("team_score")
        expect(payload).not.toHaveProperty("stats")
        await waitFor(() =>
            expect(showToast).toHaveBeenCalledWith({ title: "Fixture added", variant: "success" })
        )
    })

    it("caps the date at today while it is a played match", async () => {
        await open()
        expect((screen.getByLabelText("Date") as HTMLInputElement).max).toBe(todayIso())
    })

    const overdue = makeUpcoming({
        kickoff_time: "15:00:00",
        team_name: "Kochi United",
        team_display: "Kochi United",
        competition_name: "District League",
        match_format: "seven",
        venue: "Town ground",
        notes: "Bring the away kit",
        position: { id: "pos-st", name: "Striker" },
        is_overdue: true,
    })

    it("takes its result in one PATCH on its own id, with everything it already had", async () => {
        const { onClose } = await open({ fixture: overdue })
        tap("Add result")
        tap("One more for Kochi United")
        tap("Save result")

        await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1))
        expect(api.create).not.toHaveBeenCalled()
        const [id, payload] = api.update.mock.calls[0]
        expect(id).toBe("fixture-1")
        expect(payload).toMatchObject({
            status: "played",
            date: "2026-05-09",
            team_name: "Kochi United",
            opponent_name: "Riverside FC",
            match_format: "seven",
            competition_name: "District League",
            venue: "Town ground",
            notes: "Bring the away kit",
            team_score: 1,
            opponent_score: 0,
        })
        expect(payload).not.toHaveProperty("client_ref")
        expect(payload).not.toHaveProperty("photos")
        await waitFor(() => expect(onClose).toHaveBeenCalled())
        expect(showToast.mock.calls[0][0]).toMatchObject({ title: "Match logged" })
    })

    it("opens on the result with startPlayed, and closes without asking", async () => {
        const { onClose } = await open({ fixture: overdue, startPlayed: true })
        expect(screen.getByRole("dialog", { name: "Add result" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Add result" })).toBeNull()
        expect(opponentShown()).toBe("Opponent, Riverside FC")

        tap("Close")
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
        expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    describe("with no position", () => {
        const bare = { ...overdue, position: null }
        const position = () => screen.getByRole("combobox", { name: /^Position/ }).textContent

        it("opens on the player's main one, and sends it", async () => {
            await open({ fixture: bare, startPlayed: true })
            openDetails()
            expect(position()).toContain("Striker")
            tap("One more for Kochi United")
            tap("Save result")
            await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1))
            expect(api.update.mock.calls[0][1].position).toBe("pos-st")
        })

        it.each([
            ["an overdue card", { fixture: bare, startPlayed: true }],
            ["the reminder", {
                entry: makeEntry({ status: "scheduled", result: "na", position: null }),
                startPlayed: true,
            }],
            ["an edit", { fixture: bare }],
        ])("asks nothing when closed at once: %s", async (_, props) => {
            const { onClose } = await open(props)
            // Nor is it kept as something the player typed.
            act(() => void window.dispatchEvent(new Event("pagehide")))
            expect(localStorage.getItem(draftKey(USER, "entry" in props ? "match-1" : "fixture-1"))).toBeNull()
            tap("Close")
            await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
            expect(screen.queryByRole("alertdialog")).toBeNull()
        })

        it("asks nothing after 'Not played yet' either", async () => {
            const { onClose } = await open({ fixture: bare, startPlayed: true })
            tap(/Not played yet/)
            tap("Close")
            await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
            expect(screen.queryByRole("alertdialog")).toBeNull()
        })

        it("leaves a played match that has none alone", async () => {
            // A match already played opens with its details showing.
            await open({ entry: makeEntry({ position: null }) })
            expect(position()).toContain("Not set")
        })
    })

    describe("after 'Not played yet'", () => {
        const undo = () => tap(/Not played yet/)

        it("is titled by what it is now", async () => {
            await open({ fixture: overdue, startPlayed: true })
            undo()
            expect(screen.getByRole("dialog", { name: "Edit fixture" })).toBeTruthy()
            tap("Add result")
            expect(screen.getByRole("dialog", { name: "Add result" })).toBeTruthy()
        })

        it("does not count the switch, or what it cleared, as a change", async () => {
            const { onClose } = await open({ fixture: overdue, startPlayed: true })
            tap("One more for Kochi United", 2)
            undo()
            tap("Close")
            await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
            expect(screen.queryByRole("alertdialog")).toBeNull()
        })

        it("still asks about a real edit", async () => {
            const { onClose } = await open({ fixture: overdue, startPlayed: true })
            await setOpponent("Northgate United")
            undo()
            tap("Close")
            expect(await screen.findByRole("alertdialog")).toBeTruthy()
            expect(onClose).not.toHaveBeenCalled()
        })
    })
})

describe("editing", () => {
    it("opens on the match as it was saved, details and all", async () => {
        await open({
            entry: makeEntry({
                stats: [logged("Goals", 2)],
                match_format: "seven" as MatchFormat,
                competition_name: "District League",
            }),
        })
        expect(screen.getByRole("dialog", { name: "Edit match" })).toBeTruthy()
        expect(valueOf("Kochi United goals")).toBe("3")
        expect(valueOf(/^My goals/)).toBe("2")
        expect(valueOf(/^Competition/)).toBe("District League")
    })

    it("asks an old match for the score it never had", async () => {
        await open({ entry: makeOldEntry() })
        expect(saveButton("Save changes").disabled).toBe(true)
        expect(screen.getByText("Add the score to save")).toBeTruthy()
    })
})

// ── Drafts ────────────────────────────────────────────────────

describe("the draft", () => {
    const keep = () =>
        act(async () => {
            window.dispatchEvent(new Event("pagehide"))
        })

    it("comes back after the app is killed, with the same client_ref", async () => {
        const first = await open()
        await setOpponent("Riverside FC")
        tap("One more for Your team")
        await keep()
        const kept = readDraft(USER, NEW_MATCH, emptyMatchEntryForm())
        expect(kept?.clientRef).toBeTruthy()
        first.unmount()

        await open()
        expect(screen.getByText("We kept what you typed last time.")).toBeTruthy()
        expect(opponentShown()).toBe("Opponent, Riverside FC")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0].client_ref).toBe(kept?.clientRef)
        // Saved, so there is nothing to bring back.
        await waitFor(() =>
            expect(localStorage.getItem(draftKey(USER, NEW_MATCH))).toBeNull()
        )
    })

    it("goes when the player starts again, and the new match gets its own id", async () => {
        const first = await open()
        await setOpponent("Riverside FC")
        await keep()
        const ref = readDraft(USER, NEW_MATCH, emptyMatchEntryForm())?.clientRef
        first.unmount()

        await open()
        tap("Start again")
        expect(opponentShown()).toBe("Add opponent")
        expect(screen.queryByText("We kept what you typed last time.")).toBeNull()
        expect(localStorage.getItem(draftKey(USER, NEW_MATCH))).toBeNull()

        tap("One more for Your team")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0].client_ref).not.toBe(ref)
    })

    it("is dropped on Discard", async () => {
        const { onClose } = await open()
        await setOpponent("Riverside FC")
        await keep()
        expect(localStorage.getItem(draftKey(USER, NEW_MATCH))).not.toBeNull()

        tap("Close")
        fireEvent.click(await screen.findByRole("button", { name: "Discard" }))
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
        expect(localStorage.getItem(draftKey(USER, NEW_MATCH))).toBeNull()
    })
})

// ── No connection ─────────────────────────────────────────────

describe("with no connection", () => {
    it("keeps a new match on the phone, closes, and says so", async () => {
        api.create.mockRejectedValueOnce(networkError())
        const { onClose } = await open()
        await setOpponent("Riverside FC")
        tap("One more for Your team")
        tap("Save match")

        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
        const [item] = useMatchOutboxStore.getState().items
        const sent = api.create.mock.calls[0][0]
        expect(item).toMatchObject({ kind: "create", userId: USER, status: "pending" })
        // The same id both times, so the server can't log it twice.
        expect(item.id).toBe(sent.client_ref)
        expect(item.payload).toEqual(sent)
        expect(showToast).toHaveBeenCalledTimes(1)
        expect(showToast.mock.calls[0][0]).toMatchObject({
            title: "Saved on your phone",
            message: "It'll send when you're back online.",
        })
    })

    it("does not even try when the phone already knows it is offline", async () => {
        const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
        await open()
        tap("One more for Your team")
        tap("Save match")
        await waitFor(() => expect(useMatchOutboxStore.getState().items).toHaveLength(1))
        expect(api.create).not.toHaveBeenCalled()
        online.mockRestore()
    })

    it("keeps a fixture's result under the fixture's own id", async () => {
        api.update.mockRejectedValueOnce(networkError())
        await open({ fixture: makeUpcoming(), startPlayed: true })
        tap("One more for Your team")
        tap("Save result")
        await waitFor(() => expect(useMatchOutboxStore.getState().items).toHaveLength(1))
        expect(useMatchOutboxStore.getState().items[0]).toMatchObject({
            kind: "update",
            id: "fixture-1",
            payload: { status: "played", team_score: 1 },
        })
    })
})

// ── Closing ───────────────────────────────────────────────────

describe("closing", () => {
    const dirty = () => setOpponent("Riverside FC")

    it("takes one back press when nothing has changed", async () => {
        const { onClose } = await open()
        act(() => window.history.back())
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
        expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    it("asks first on a back press when something has, and keeps the form", async () => {
        const { onClose } = await open()
        await dirty()
        act(() => window.history.back())

        const confirm = await screen.findByRole("alertdialog")
        expect(confirm.textContent).toContain("Discard this match?")
        tap("Keep editing")
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
        expect(onClose).not.toHaveBeenCalled()
        expect(opponentShown()).toBe("Opponent, Riverside FC")
    })

    it("lets a back press close the question and leave the sheet", async () => {
        const { onClose } = await open()
        await dirty()
        tap("Close")
        await screen.findByRole("alertdialog")
        act(() => window.history.back())
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
        expect(onClose).not.toHaveBeenCalled()
        expect(screen.getByRole("dialog")).toBeTruthy()
    })

    it("lets Esc close the question only", async () => {
        const { onClose } = await open()
        await dirty()
        tap("Close")
        await screen.findByRole("alertdialog")
        fireEvent.keyDown(document, { key: "Escape" })
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
        expect(onClose).not.toHaveBeenCalled()
    })

    it("has a way out while the catalogs are still loading", async () => {
        sportsState.loading = true
        const { onClose } = await open()
        fireEvent.keyDown(window, { key: "Escape" })
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    })
})
