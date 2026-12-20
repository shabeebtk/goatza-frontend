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

/** The name fields, not the score steppers that borrow the same words. */
const OPPONENT = /^Opponent(?! goals| penalties)/
const YOUR_TEAM = /^Your team(?! goals| penalties)/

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

// ── The short part ────────────────────────────────────────────

describe("logging a played match", () => {
    it("takes six taps, and sends only what was filled in", async () => {
        const { onClose } = await open()

        type(OPPONENT, "Riverside FC")
        tap("One more for Your team", 2)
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
            team_score: 2,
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
        tap("One more Goals", 2)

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

        type(OPPONENT, "Riverside FC")
        tap("One more for Your team", 3)
        tap("Save match")

        expect((await screen.findByText("That date is too old.")).closest("[role=alert]")).toBeTruthy()
        expect(onClose).not.toHaveBeenCalled()
        expect(valueOf(OPPONENT)).toBe("Riverside FC")
        expect(valueOf("Your team goals")).toBe("3")
        expect(saveButton().disabled).toBe(false)
        // The player can fix this one, so it is not put in the queue.
        expect(useMatchOutboxStore.getState().items).toEqual([])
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
        type(YOUR_TEAM, "Kochi United")
        type(OPPONENT, "Riverside FC")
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

    it("opens on the last team, with the player's clubs beside it", async () => {
        seedDiary([makeEntry({ team_name: "Kochi United", team_display: "Kochi United" })])
        sportsState.career = [stint]
        await open()

        expect(chip("Your teams", "Kochi United").getAttribute("aria-pressed")).toBe("true")
        expect(chip("Your teams", "Riverbank FC").getAttribute("aria-pressed")).toBe("false")

        tap("One more for Kochi United")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            team_name: "Kochi United",
            career_entry: null,
        })
    })

    it("sends the club from the career rather than its name", async () => {
        sportsState.career = [stint]
        await open()

        fireEvent.click(chip("Your teams", "Riverbank FC"))
        tap("One more for Riverbank FC")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            team_name: "",
            career_entry: "career-1",
        })
    })

    it("takes any other team typed in", async () => {
        sportsState.career = [stint]
        await open()
        expect(screen.queryByPlaceholderText("Who did you play for?")).toBeNull()

        tap("Other team")
        fireEvent.change(screen.getByPlaceholderText("Who did you play for?"), {
            target: { value: "College XI" },
        })
        tap("One more for College XI")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0]).toMatchObject({
            team_name: "College XI",
            career_entry: null,
        })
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
        expect(valueOf(OPPONENT)).toBe("Riverside FC")

        tap("Close")
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
        expect(screen.queryByRole("alertdialog")).toBeNull()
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
            type(OPPONENT, "Northgate United")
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
        type(OPPONENT, "Riverside FC")
        tap("One more for Your team")
        await keep()
        const kept = readDraft(USER, NEW_MATCH, emptyMatchEntryForm())
        expect(kept?.clientRef).toBeTruthy()
        first.unmount()

        await open()
        expect(screen.getByText("We kept what you typed last time.")).toBeTruthy()
        expect(valueOf(OPPONENT)).toBe("Riverside FC")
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
        type(OPPONENT, "Riverside FC")
        await keep()
        const ref = readDraft(USER, NEW_MATCH, emptyMatchEntryForm())?.clientRef
        first.unmount()

        await open()
        tap("Start again")
        expect(valueOf(OPPONENT)).toBe("")
        expect(screen.queryByText("We kept what you typed last time.")).toBeNull()
        expect(localStorage.getItem(draftKey(USER, NEW_MATCH))).toBeNull()

        tap("One more for Your team")
        tap("Save match")
        await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
        expect(api.create.mock.calls[0][0].client_ref).not.toBe(ref)
    })

    it("is dropped on Discard", async () => {
        const { onClose } = await open()
        type(OPPONENT, "Riverside FC")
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
        type(OPPONENT, "Riverside FC")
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
    const dirty = () => type(OPPONENT, "Riverside FC")

    it("takes one back press when nothing has changed", async () => {
        const { onClose } = await open()
        act(() => window.history.back())
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
        expect(screen.queryByRole("alertdialog")).toBeNull()
    })

    it("asks first on a back press when something has, and keeps the form", async () => {
        const { onClose } = await open()
        dirty()
        act(() => window.history.back())

        const confirm = await screen.findByRole("alertdialog")
        expect(confirm.textContent).toContain("Discard this match?")
        tap("Keep editing")
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
        expect(onClose).not.toHaveBeenCalled()
        expect(valueOf(OPPONENT)).toBe("Riverside FC")
    })

    it("lets a back press close the question and leave the sheet", async () => {
        const { onClose } = await open()
        dirty()
        tap("Close")
        await screen.findByRole("alertdialog")
        act(() => window.history.back())
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
        expect(onClose).not.toHaveBeenCalled()
        expect(screen.getByRole("dialog")).toBeTruthy()
    })

    it("lets Esc close the question only", async () => {
        const { onClose } = await open()
        dirty()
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
