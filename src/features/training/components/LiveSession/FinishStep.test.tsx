// @vitest-environment jsdom
/**
 * The finish step. Pins the order that keeps a session from being lost: the
 * payload goes into the outbox FIRST, then sendNow. A refusal shows the
 * server's sentence and stays on this screen; saved goes on with the server's
 * answer; anything else (offline, a retry, auth) goes on to "Saved on this
 * phone" with saved = null.
 *
 * Start and End are a native date and time each, pre-filled with the Start
 * and Finish taps in the training zone. Untouched, the exact instants are sent
 * and the duration is the time the session ran; changed, the duration is
 * end − start. Each of finishTimes' rules shows its sentence under its field
 * and holds Save. The rules themselves, at their edges, are finishTimes.test.
 *
 * "Now" is pinned (Date only: React's own timers stay real) two minutes after
 * the Finish tap, so the fixtures' dates keep meaning the same thing.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useOutboxStore } from "../../store/outbox.store"
import type { LiveSession } from "../../store/liveSessionLogic"
import { DEFAULT_UNITS, emptySetValues, type SessionPayload } from "../../types"
import FinishStep from "./FinishStep"
import { FINISH_MESSAGES } from "./finishTimes"

const mocks = vi.hoisted(() => ({
  sendNow: vi.fn(),
  outboxAtSend: [] as unknown[],
}))

vi.mock("../../store/outboxSync", () => ({ sendNow: mocks.sendNow }))
vi.mock("@/shared/hooks/useGuardedBack", () => ({
  useGuardedBack: (onBack: () => void) => ({ guard: null, close: onBack }),
}))
vi.mock("@/shared/hooks/useVisualViewport", () => ({ useVisualViewport: () => undefined }))
vi.mock("@/shared/utils/settleViewport", () => ({ settleViewport: () => Promise.resolve() }))
vi.mock("../../hooks/useTrainingUnits", () => ({
  useTrainingUnits: () => ({
    units: DEFAULT_UNITS,
    settings: { timezone: "Asia/Kolkata" },
    timeZone: "Asia/Kolkata",
    today: "2026-12-07",
  }),
}))
vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))

// 00:30 to 01:00 on 7 December in India (still 6 December in UTC): the
// session belongs to the TRAINING zone's day.
const FINISHED = Date.parse("2026-12-06T19:30:00Z")
const STARTED = FINISHED - 30 * 60_000
/** 01:02 on 7 December in India. */
const NOW = FINISHED + 2 * 60_000

const values = (reps: number | null) => ({ ...emptySetValues(), reps })

const session = (startedAt = STARTED): LiveSession => ({
  userId: "u1",
  clientId: "client-xyz",
  startedAt,
  routineId: "r-1",
  programDayId: null,
  name: "Morning",
  sportId: null,
  exercises: [
    {
      key: "a",
      exerciseId: "ex-a",
      name: "Push-ups",
      measure: "reps",
      perSide: false,
      categoryKey: "strength",
      thumbUrl: null,
      group: null,
      restSeconds: 60,
      notes: "",
      sets: [
        { key: "a1", side: "", values: values(10), target: null, done: true },
        { key: "a2", side: "", values: values(8), target: null, done: true },
        { key: "a3", side: "", values: values(6), target: null, done: false },
      ],
    },
    {
      key: "b",
      exerciseId: "ex-b",
      name: "Squats",
      measure: "reps",
      perSide: false,
      categoryKey: "strength",
      thumbUrl: null,
      group: null,
      restSeconds: 60,
      notes: "",
      sets: [{ key: "b1", side: "", values: values(null), target: null, done: false }],
    },
  ],
  rest: null,
  timer: null,
  current: null,
})

const onBack = vi.fn()
const onDone = vi.fn()
let qc: QueryClient

const renderStep = ({ startedAt = STARTED, finishedAt = FINISHED } = {}) =>
  render(
    <QueryClientProvider client={qc}>
      <FinishStep session={session(startedAt)} finishedAt={finishedAt} onBack={onBack} onDone={onDone} />
    </QueryClientProvider>
  )

const save = () => screen.getByRole("button", { name: "Save session" }) as HTMLButtonElement
const input = (label: "Start date" | "Start time" | "End date" | "End time") =>
  screen.getByLabelText(label) as HTMLInputElement
const change = (label: Parameters<typeof input>[0], value: string) =>
  fireEvent.change(input(label), { target: { value } })
/** The read-only duration under Start and End. */
const duration = () => screen.getByText("Duration").nextElementSibling?.textContent
const clickSave = async () => {
  await act(async () => {
    fireEvent.click(save())
  })
}
const queued = () => (mocks.outboxAtSend[0] as { userId: string; payload: SessionPayload }).payload

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  qc = new QueryClient()
  onBack.mockReset()
  onDone.mockReset()
  mocks.outboxAtSend = []
  mocks.sendNow.mockReset()
  mocks.sendNow.mockImplementation(async () => {
    mocks.outboxAtSend = useOutboxStore.getState().items
    return { kind: "retry", message: "x" }
  })
  localStorage.clear()
  useOutboxStore.setState({ items: [] })
  useAuthStore.setState({ user: { id: "u1", role: "player" }, actorType: "user", accessToken: "t" } as never)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("FinishStep", () => {
  it("sums up the ticked sets only and pre-fills Start and End with the taps, in the training zone", () => {
    renderStep()
    const summary = document.querySelector("dl")!
    expect(summary.textContent).toContain("Exercises1")
    expect(summary.textContent).toContain("Sets2")
    expect(summary.textContent).toContain("Highlight18 reps")
    expect((screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Morning")

    expect(input("Start date").value).toBe("2026-12-07")
    expect(input("Start time").value).toBe("00:30")
    expect(input("End date").value).toBe("2026-12-07")
    expect(input("End time").value).toBe("01:00")
    expect(duration()).toBe("30 min")
    expect(save().disabled).toBe(false)
  })

  it("offers start and end dates from two days back to today", () => {
    renderStep()
    for (const label of ["Start date", "End date"] as const) {
      expect(input(label).getAttribute("min")).toBe("2026-12-05")
      expect(input(label).getAttribute("max")).toBe("2026-12-07")
    }
  })

  it("untouched, sends the exact taps and the time the session ran, to the second", async () => {
    // Started at 00:29:43: the box shows the minute, the payload keeps the second.
    const startedAt = STARTED - 17_000
    renderStep({ startedAt })
    expect(input("Start time").value).toBe("00:29")
    await clickSave()

    expect(queued()).toMatchObject({
      started_at: new Date(startedAt).toISOString(),
      ended_at: new Date(FINISHED).toISOString(),
      duration_seconds: 1817,
      local_date: "2026-12-07",
    })
  })

  it("changed, sends what the boxes say and end − start as the duration", async () => {
    renderStep()
    change("Start date", "2026-12-06")
    change("Start time", "23:45")
    expect(duration()).toBe("1 h 15 min")
    await clickSave()

    expect(queued()).toMatchObject({
      started_at: "2026-12-06T18:15:00.000Z",
      // The end was not touched: it keeps its exact instant.
      ended_at: new Date(FINISHED).toISOString(),
      duration_seconds: 4500,
      // The day the session STARTED, in the training zone.
      local_date: "2026-12-06",
    })
  })

  it.each([
    ["the end in the future", "End time", "01:10", "end", FINISH_MESSAGES.endInFuture],
    ["the end before the start", "End time", "00:20", "end", FINISH_MESSAGES.endBeforeStart],
    ["a start more than 2 days ago", "Start date", "2026-12-04", "start", FINISH_MESSAGES.startTooOld],
    ["a cleared start time", "Start time", "", "start", FINISH_MESSAGES.missing],
    ["a cleared end date", "End date", "", "end", FINISH_MESSAGES.missing],
  ] as const)("%s says so under its field and holds Save", (_, label, value, field, message) => {
    renderStep()
    change(label, value)

    const error = document.getElementById(`finish-${field}-error`)
    expect(error?.textContent).toBe(message)
    for (const box of field === "start" ? (["Start date", "Start time"] as const) : (["End date", "End time"] as const)) {
      expect(input(box).getAttribute("aria-invalid")).toBe("true")
      expect(input(box).getAttribute("aria-describedby")).toBe(`finish-${field}-error`)
    }
    expect(duration()).toBe("—")
    expect(save().disabled).toBe(true)
  })

  it("a session under a minute says so", () => {
    // Started at 00:30:20; an end of 00:31 leaves 40 seconds.
    renderStep({ startedAt: STARTED + 20_000 })
    change("End time", "00:31")

    expect(screen.getByText(FINISH_MESSAGES.tooShort)).toBeTruthy()
    expect(save().disabled).toBe(true)
  })

  it("a session over 12 hours says so", () => {
    renderStep()
    change("Start date", "2026-12-06")
    change("Start time", "12:59")

    expect(screen.getByText(FINISH_MESSAGES.tooLong)).toBeTruthy()
    expect(save().disabled).toBe(true)

    // Exactly 12 hours is allowed.
    change("Start time", "13:00")
    expect(screen.queryByText(FINISH_MESSAGES.tooLong)).toBeNull()
    expect(duration()).toBe("12 h 00 min")
    expect(save().disabled).toBe(false)
  })

  it("fixing a box clears its sentence and lets Save go again", () => {
    renderStep()
    change("End time", "00:20")
    expect(save().disabled).toBe(true)

    change("End time", "00:50")
    expect(document.getElementById("finish-end-error")).toBeNull()
    expect(input("End time").getAttribute("aria-invalid")).toBeNull()
    expect(duration()).toBe("20 min")
    expect(save().disabled).toBe(false)
  })

  it("checks the rules again with the exact time at the Save tap", async () => {
    renderStep()
    // The screen was left open: the start is now more than two days old, but
    // the 30-second redraw hasn't come yet.
    vi.setSystemTime(NOW + 3 * 86_400_000)
    expect(save().disabled).toBe(false)
    await clickSave()

    expect(mocks.sendNow).not.toHaveBeenCalled()
    expect(useOutboxStore.getState().items).toEqual([])
    expect(onDone).not.toHaveBeenCalled()
  })

  it("puts the session in the outbox, THEN sends it, and lands on the done screen", async () => {
    const saved = { session: { id: "s-1" }, new_pbs: [], streak: {} }
    mocks.sendNow.mockImplementation(async () => {
      mocks.outboxAtSend = useOutboxStore.getState().items
      return { kind: "saved", saved }
    })
    renderStep()
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Late one" } })
    change("Start time", "00:40")
    fireEvent.click(screen.getByRole("radio", { name: "Good" }))
    fireEvent.change(document.getElementById("finish-notes")!, { target: { value: " Felt sharp " } })
    await clickSave()

    expect(mocks.sendNow).toHaveBeenCalledWith("client-xyz", qc)
    expect(mocks.outboxAtSend).toHaveLength(1)
    const item = mocks.outboxAtSend[0] as { userId: string; payload: SessionPayload }
    expect(item.userId).toBe("u1")
    expect(item.payload).toMatchObject({
      client_id: "client-xyz",
      routine_id: "r-1",
      name: "Late one",
      duration_seconds: 1200,
      local_date: "2026-12-07",
      timezone: "Asia/Kolkata",
      feel: 4,
      notes: "Felt sharp",
    })
    expect(item.payload.exercises).toEqual([
      { exercise_id: "ex-a", order: 0, group: null, sets: [{ order: 0, reps: 10 }, { order: 1, reps: 8 }] },
    ])

    expect(onDone).toHaveBeenCalledTimes(1)
    const result = onDone.mock.calls[0][0]
    expect(result.saved).toBe(saved)
    expect(result.local).toMatchObject({ name: "Late one", localDate: "2026-12-07", durationSeconds: 1200 })
    expect(result.local.stats).toMatchObject({ exercises: 1, sets: 2, reps: 18 })
  })

  it("a refusal shows the server's sentence and stays", async () => {
    mocks.sendNow.mockResolvedValue({ kind: "refused", message: "Players only.", fields: {} })
    renderStep()
    await clickSave()
    expect(screen.getByRole("alert").textContent).toContain("Players only.")
    expect(onDone).not.toHaveBeenCalled()
    expect(save().disabled).toBe(false)
  })

  it.each([
    ["retry", { kind: "retry", message: "You're offline." }],
    ["auth", { kind: "auth" }],
  ])("%s goes on with saved = null (it stays in the outbox)", async (_, outcome) => {
    mocks.sendNow.mockResolvedValue(outcome)
    renderStep()
    await clickSave()
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone.mock.calls[0][0].saved).toBeNull()
    expect(onDone.mock.calls[0][0].local.durationSeconds).toBe(1800)
    expect(useOutboxStore.getState().items.map((item) => item.clientId)).toEqual(["client-xyz"])
  })

  it("feel toggles off on a second tap and is then left out", async () => {
    renderStep()
    const good = screen.getByRole("radio", { name: "Good" })
    fireEvent.click(good)
    expect(good.getAttribute("aria-checked")).toBe("true")
    fireEvent.click(good)
    expect(good.getAttribute("aria-checked")).toBe("false")
    await clickSave()
    expect("feel" in queued()).toBe(false)
  })

  it("back returns to the session", () => {
    renderStep()
    fireEvent.click(screen.getByRole("button", { name: "Back to the session" }))
    expect(onBack).toHaveBeenCalled()
  })

  it("signed out, nothing is queued or sent", async () => {
    useAuthStore.setState({ user: null } as never)
    renderStep()
    await clickSave()
    expect(mocks.sendNow).not.toHaveBeenCalled()
    expect(useOutboxStore.getState().items).toEqual([])
  })
})
