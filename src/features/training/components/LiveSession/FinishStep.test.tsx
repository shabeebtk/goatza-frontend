// @vitest-environment jsdom
/**
 * The finish step. Pins the order that keeps a session from being lost: the
 * payload goes into the outbox FIRST, then sendNow. A refusal shows the
 * server's sentence and stays on this screen; saved goes on with the server's
 * answer; anything else (offline, a retry, auth) goes on to "Saved on this
 * phone" with saved = null. The duration can't be longer than the session
 * has run plus a minute.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useOutboxStore } from "../../store/outbox.store"
import type { LiveSession } from "../../store/liveSessionLogic"
import { DEFAULT_UNITS, emptySetValues, type SessionPayload } from "../../types"
import FinishStep from "./FinishStep"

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

const values = (reps: number | null) => ({ ...emptySetValues(), reps })

const session = (): LiveSession => ({
  userId: "u1",
  clientId: "client-xyz",
  startedAt: STARTED,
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

const renderStep = () =>
  render(
    <QueryClientProvider client={qc}>
      <FinishStep session={session()} finishedAt={FINISHED} onBack={onBack} onDone={onDone} />
    </QueryClientProvider>
  )

const save = () => screen.getByRole("button", { name: "Save session" }) as HTMLButtonElement
const minutes = () => screen.getByRole("textbox", { name: "Minutes" }) as HTMLInputElement
const hours = () => screen.getByRole("textbox", { name: "Hours" }) as HTMLInputElement
const clickSave = async () => {
  await act(async () => {
    fireEvent.click(save())
  })
}

beforeEach(() => {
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

afterEach(cleanup)

describe("FinishStep", () => {
  it("sums up the ticked sets only and starts at the elapsed time", () => {
    renderStep()
    const summary = document.querySelector("dl")!
    expect(summary.textContent).toContain("Exercises1")
    expect(summary.textContent).toContain("Sets2")
    expect(summary.textContent).toContain("Highlight18 reps")
    expect(hours().value).toBe("0")
    expect(minutes().value).toBe("30")
    expect((screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Morning")
  })

  it("the duration can be at most the elapsed time plus a minute", () => {
    renderStep()
    fireEvent.change(minutes(), { target: { value: "31" } })
    expect(screen.queryByText("That's longer than this session has run.")).toBeNull()
    expect(save().disabled).toBe(false)

    fireEvent.change(minutes(), { target: { value: "32" } })
    expect(screen.getByText("That's longer than this session has run.")).toBeTruthy()
    expect(minutes().getAttribute("aria-invalid")).toBe("true")
    expect(save().disabled).toBe(true)

    fireEvent.change(minutes(), { target: { value: "0" } })
    expect(screen.getByText("Enter how long you trained.")).toBeTruthy()
    expect(save().disabled).toBe(true)

    fireEvent.change(minutes(), { target: { value: "75" } })
    expect(minutes().value).toBe("59")
  })

  it("puts the session in the outbox, THEN sends it, and lands on the done screen", async () => {
    const saved = { session: { id: "s-1" }, new_pbs: [], streak: {} }
    mocks.sendNow.mockImplementation(async () => {
      mocks.outboxAtSend = useOutboxStore.getState().items
      return { kind: "saved", saved }
    })
    renderStep()
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Late one" } })
    fireEvent.change(minutes(), { target: { value: "20" } })
    fireEvent.click(screen.getByRole("radio", { name: "Good" }))
    fireEvent.change(document.getElementById("finish-notes")!, { target: { value: " Felt sharp " } })
    await clickSave()

    expect(mocks.sendNow).toHaveBeenCalledWith("client-xyz", qc)
    expect(mocks.outboxAtSend).toHaveLength(1)
    const queued = mocks.outboxAtSend[0] as { userId: string; payload: SessionPayload }
    expect(queued.userId).toBe("u1")
    expect(queued.payload).toMatchObject({
      client_id: "client-xyz",
      routine_id: "r-1",
      name: "Late one",
      duration_seconds: 1200,
      local_date: "2026-12-07",
      timezone: "Asia/Kolkata",
      feel: 4,
      notes: "Felt sharp",
    })
    expect(queued.payload.exercises).toEqual([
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
    const queued = mocks.outboxAtSend[0] as { payload: SessionPayload }
    expect("feel" in queued.payload).toBe(false)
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
