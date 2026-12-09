// @vitest-environment jsdom
/**
 * "Session saved" vs "Saved on this phone": the server's answer when there is
 * one, else the numbers computed on the phone and a promise it will sync.
 * New bests with what they beat ("was …"), the week card only with a server
 * answer, the share slot, and the show-on-profile card whose "Not now" is
 * remembered under "goatza:training:profile-card-dismissed". "Badge earned"
 * under the numbers for the badges the save earned (one, or a row), marked
 * seen once with those keys; nothing for an offline save. The Program card when
 * the save trained a program day: "Week 1 · Day 3 done" and what's next, or
 * "Program complete!"; a link to the program either way. The Challenges block
 * under the program card and above the share slot: "{name} · 7 / 12 sessions"
 * with a thin bar, "Challenge complete!" for the one this save completed
 * (without its medal: the badge card above has it), "{name} · Completed" for
 * one done earlier; nothing offline or with none.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { kickoffNewBadge, sessionChallenge } from "@/features/badges/__fixtures__/challenges"
import type { NewBadge } from "@/features/badges/types"
import { programSummarySchema, type SessionSaved, type Stats } from "../../types"
import SessionDone, { type LocalSummary } from "./SessionDone"

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  mutate: vi.fn(),
  markSeen: vi.fn(),
  settings: { show_on_profile: false } as { show_on_profile: boolean } | undefined,
}))

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }))
vi.mock("../../hooks/useTraining", () => ({
  useUpdateTrainingSettings: () => ({ mutate: mocks.mutate, isPending: false }),
}))
vi.mock("../../hooks/useTrainingUnits", () => ({
  useTrainingUnits: () => ({
    units: { units_weight: "kg", units_distance: "metric" },
    today: "2026-12-06",
    timeZone: "Asia/Kolkata",
    settings: mocks.settings,
  }),
}))
vi.mock("../WeekStreakCard/WeekStreakCard", () => ({
  default: ({ today }: { today: string }) => <div data-testid="week-card">{today}</div>,
}))
vi.mock("@/features/badges/hooks/useBadges", () => ({
  useMarkBadgesSeen: () => ({ mutate: mocks.markSeen }),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))

const KEY = "goatza:training:profile-card-dismissed"

const stats = (overrides: Partial<Stats> = {}): Stats => ({
  exercises: 2,
  sets: 6,
  reps: 48,
  count: 0,
  made: 0,
  attempts: 0,
  distance_m: 0,
  volume_kg: 0,
  work_seconds: 0,
  highlight: { kind: "reps", value: 48, of: null },
  ...overrides,
})

const saved = (overrides: Partial<SessionSaved> = {}): SessionSaved =>
  ({
    session: { id: "s-1", name: "Leg day", local_date: "2026-12-06", duration_seconds: 2700, stats: stats() },
    new_pbs: [],
    streak: { current_weeks: 3 },
    ...overrides,
  }) as unknown as SessionSaved

const badge = (key: string, name: string, tier: string, threshold: number): NewBadge => ({
  key,
  name,
  description: "",
  icon: "mdi:run",
  area: "training",
  tier,
  threshold,
  unit: "sessions",
  unit_singular: "session",
})

const local: LocalSummary = {
  name: "Phone session",
  localDate: "2026-12-05",
  durationSeconds: 1500,
  stats: stats({ sets: 4, highlight: { kind: "touches", value: 120, of: null } }),
}


beforeEach(() => {
  mocks.replace.mockReset()
  mocks.mutate.mockReset()
  mocks.markSeen.mockReset()
  mocks.settings = { show_on_profile: false }
  localStorage.clear()
})

afterEach(cleanup)

describe("SessionDone", () => {
  it("with the server's answer: Session saved, its numbers and the week", () => {
    render(<SessionDone saved={saved()} local={local} />)
    expect(screen.getByRole("heading", { name: "Session saved" })).toBeTruthy()
    expect(screen.getByText("Leg day · Today")).toBeTruthy()
    expect(screen.queryByText("It will sync automatically.")).toBeNull()
    expect(screen.getByText("45 min")).toBeTruthy()
    expect(screen.getByText("6")).toBeTruthy()
    expect(screen.getByText("48 reps")).toBeTruthy()
    expect(screen.getByTestId("week-card")).toBeTruthy()
  })

  it("without one: Saved on this phone, the phone's numbers, no week", () => {
    render(<SessionDone saved={null} local={local} />)
    expect(screen.getByRole("heading", { name: "Saved on this phone" })).toBeTruthy()
    expect(screen.getByText("It will sync automatically.")).toBeTruthy()
    expect(screen.getByText("Phone session · Yesterday")).toBeTruthy()
    expect(screen.getByText("25 min")).toBeTruthy()
    expect(screen.getByText("4")).toBeTruthy()
    expect(screen.getByText("120 touches")).toBeTruthy()
    expect(screen.queryByTestId("week-card")).toBeNull()
  })

  it("lists new bests with what they beat", () => {
    render(
      <SessionDone
        saved={saved({
          new_pbs: [
            { metric: "max_reps", label: "Most reps", field: "reps", value: 12, exercise_name: "Push-ups", previous: 10 },
            { metric: "max_weight", label: "Heaviest", field: "weight_kg", value: 62.5, exercise_name: "Squat", previous: null },
          ] as SessionSaved["new_pbs"],
        })}
        local={null}
      />
    )
    expect(screen.getByRole("heading", { name: "New bests" })).toBeTruthy()
    const items = screen.getAllByRole("listitem")
    expect(items[0].textContent).toBe("Push-ups · Most reps · 12 repswas 10 reps")
    expect(items[1].textContent).toBe("Squat · Heaviest · 62.5 kg")
    expect(screen.getAllByText(/^was /)).toHaveLength(1)
  })

  it("no new bests, no section", () => {
    render(<SessionDone saved={saved()} local={null} />)
    expect(screen.queryByRole("heading", { name: "New bests" })).toBeNull()
  })

  it("renders the share slot it is given", () => {
    render(<SessionDone saved={saved()} local={null} shareSlot={<button>Share</button>} />)
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy()
  })

  it("offers to show training on the profile; the switch turns it on", () => {
    render(<SessionDone saved={saved()} local={null} />)
    fireEvent.click(screen.getByRole("switch", { name: "Show your training on your profile" }))
    expect(mocks.mutate).toHaveBeenCalledWith({ show_on_profile: true })
  })

  it("Not now hides the card and remembers it", () => {
    const { unmount } = render(<SessionDone saved={saved()} local={null} />)
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(screen.queryByRole("switch")).toBeNull()
    expect(localStorage.getItem(KEY)).toBe("1")
    unmount()

    render(<SessionDone saved={saved()} local={null} />)
    expect(screen.queryByRole("switch")).toBeNull()
  })

  it("no card when training is already on the profile, or settings aren't known", () => {
    mocks.settings = { show_on_profile: true }
    const { unmount } = render(<SessionDone saved={saved()} local={null} />)
    expect(screen.queryByRole("switch")).toBeNull()
    unmount()
    mocks.settings = undefined
    render(<SessionDone saved={saved()} local={null} />)
    expect(screen.queryByRole("switch")).toBeNull()
  })

  it("Done goes to training, or to the caller's onDone", () => {
    const { unmount } = render(<SessionDone saved={saved()} local={null} />)
    fireEvent.click(screen.getByRole("button", { name: "Done" }))
    expect(mocks.replace).toHaveBeenCalledWith("/training")
    unmount()

    const onDone = vi.fn()
    render(<SessionDone saved={null} local={local} onDone={onDone} />)
    fireEvent.click(screen.getByRole("button", { name: "Done" }))
    expect(onDone).toHaveBeenCalled()
    expect(mocks.replace).toHaveBeenCalledTimes(1)
  })

  it("one badge: Badge earned under the numbers, before New bests, then seen", () => {
    render(
      <SessionDone
        saved={saved({
          new_badges: [badge("committed", "Committed", "silver", 50)],
          new_pbs: [
            { metric: "max_reps", label: "Most reps", field: "reps", value: 12, exercise_name: "Push-ups", previous: 10 },
          ] as SessionSaved["new_pbs"],
        })}
        local={null}
      />
    )

    const heading = screen.getByRole("heading", { name: "Badge earned" })
    const card = heading.closest("section") as HTMLElement
    expect(within(card).getByRole("img", { name: "Committed, Silver" })).toBeTruthy()
    expect(within(card).getByText("Committed · Silver")).toBeTruthy()
    expect(within(card).getByText("50 sessions")).toBeTruthy()
    expect(within(card).getByRole("list").hasAttribute("data-row")).toBe(false)
    expect(within(card).getByRole("link", { name: "See all badges" }).getAttribute("href")).toBe("/badges")

    // Under the big numbers, before New bests.
    expect(screen.getByText("45 min").compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const bests = screen.getByRole("heading", { name: "New bests" })
    expect(heading.compareDocumentPosition(bests) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    expect(mocks.markSeen).toHaveBeenCalledTimes(1)
    expect(mocks.markSeen).toHaveBeenCalledWith(["committed"])
  })

  it("several badges: Badges earned as a row, all marked seen once", () => {
    const badges = [
      badge("committed", "Committed", "silver", 50),
      badge("minutes", "Minutes trained", "bronze", 600),
      badge("early", "Early bird", "gold", 25),
    ]
    const { rerender } = render(<SessionDone saved={saved({ new_badges: badges })} local={null} />)

    const card = screen.getByRole("heading", { name: "Badges earned" }).closest("section") as HTMLElement
    expect(within(card).getByRole("list").hasAttribute("data-row")).toBe(true)
    expect(within(card).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Committed · Silver50 sessions",
      "Minutes trained · Bronze600 sessions",
      "Early bird · Gold25 sessions",
    ])

    rerender(<SessionDone saved={saved({ new_badges: badges })} local={null} />)
    expect(mocks.markSeen).toHaveBeenCalledTimes(1)
    expect(mocks.markSeen).toHaveBeenCalledWith(["committed", "minutes", "early"])
  })

  it("no badge card for an offline save, or a save that earned none", () => {
    const { unmount } = render(<SessionDone saved={null} local={local} />)
    expect(screen.queryByRole("heading", { name: /^Badges? earned$/ })).toBeNull()
    unmount()

    render(<SessionDone saved={saved({ new_badges: [] })} local={null} />)
    expect(screen.queryByRole("heading", { name: /^Badges? earned$/ })).toBeNull()
    expect(mocks.markSeen).not.toHaveBeenCalled()
  })

  it("reads sensibly with neither an answer nor a local summary", () => {
    render(<SessionDone saved={null} local={null} />)
    expect(screen.getByText("Training session · Today")).toBeTruthy()
    expect(screen.getByText("0 s")).toBeTruthy()
  })
})

describe("the program card", () => {
  const program = (overrides: Record<string, unknown> = {}) =>
    programSummarySchema.parse({
      program_id: "p-1",
      name: "First touch",
      status: "active",
      done_days: 3,
      total_days: 12,
      progress: 0.25,
      current_day: { id: "d-4", week: 2, order: 1, title: "Juggling" },
      day_done: { week: 1, order: 3, title: "Ball work", kind: "done" },
      completed: false,
      ...overrides,
    })

  const card = () => screen.getByRole("region", { name: "Program" })

  it("the day done, the bar, and what's next", () => {
    render(<SessionDone saved={saved({ program: program() } as Partial<SessionSaved>)} local={null} />)
    const section = card()
    expect(within(section).getByText("Week 1 · Day 3 done")).toBeTruthy()
    expect(within(section).getByText("First touch")).toBeTruthy()
    expect(within(section).getByRole("progressbar", { name: "3 of 12 days" }).getAttribute("aria-valuenow")).toBe("25")
    expect(within(section).getByText("Next: Week 2 · Day 1 · Juggling")).toBeTruthy()
    expect(within(section).getByRole("link", { name: "View program" }).getAttribute("href")).toBe("/training/programs/p-1")
    expect(section.hasAttribute("data-complete")).toBe(false)
  })

  it("the save that finishes it: Program complete!, no next", () => {
    render(
      <SessionDone
        saved={saved({
          program: program({ status: "completed", completed: true, done_days: 12, progress: 1, current_day: null }),
        } as Partial<SessionSaved>)}
        local={null}
      />
    )
    const section = card()
    expect(within(section).getByText("Program complete!")).toBeTruthy()
    expect(within(section).getByText("First touch")).toBeTruthy()
    expect(within(section).queryByText(/^Next:/)).toBeNull()
    expect(within(section).getByText("12 of 12 days")).toBeTruthy()
    expect(within(section).getByRole("link", { name: "View program" }).getAttribute("href")).toBe("/training/programs/p-1")
    expect(section.hasAttribute("data-complete")).toBe(true)
  })

  it("a save that trained no program day, or an offline save: no card", () => {
    const { unmount } = render(<SessionDone saved={saved()} local={null} />)
    expect(screen.queryByRole("region", { name: "Program" })).toBeNull()
    unmount()
    render(<SessionDone saved={null} local={local} />)
    expect(screen.queryByRole("region", { name: "Program" })).toBeNull()
  })
})

describe("the challenges block", () => {
  const block = () => screen.queryByRole("region", { name: "Challenges" })

  it("a row per challenge: name, progress and a thin bar, opening the challenge", () => {
    render(
      <SessionDone
        saved={saved({ challenges: [sessionChallenge()] } as Partial<SessionSaved>)}
        local={null}
        shareSlot={<div data-testid="share" />}
      />
    )
    const section = block()!
    const row = within(section).getByRole("link")
    expect(row.textContent).toContain("January Kickoff · 7 / 12 sessions")
    expect(row.getAttribute("href")).toBe("/challenges/january-kickoff")
    expect(within(row).getByRole("progressbar", { name: "7 / 12 sessions" }).getAttribute("aria-valuenow")).toBe("58")
    expect(within(section).queryByText("Challenge complete!")).toBeNull()
    // Above the share slot.
    expect(section.compareDocumentPosition(screen.getByTestId("share")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("sits under the program card", () => {
    render(
      <SessionDone
        saved={saved({
          challenges: [sessionChallenge()],
          program: programSummarySchema.parse({
            program_id: "p-1",
            name: "First touch",
            status: "active",
            done_days: 3,
            total_days: 12,
            progress: 0.25,
          }),
        } as Partial<SessionSaved>)}
        local={null}
      />
    )
    const program = screen.getByRole("region", { name: "Program" })
    expect(program.compareDocumentPosition(block()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("the save that completed one: Challenge complete!, and no second medal", () => {
    render(
      <SessionDone
        saved={saved({
          new_badges: [kickoffNewBadge],
          challenges: [sessionChallenge({ value: 12, completed: true, completed_now: true })],
        } as Partial<SessionSaved>)}
        local={null}
      />
    )
    const section = block()!
    const row = within(section).getByRole("link")
    expect(within(row).getByText("Challenge complete!")).toBeTruthy()
    expect(row.textContent).toContain("January Kickoff · 12 / 12 sessions")
    expect(row.hasAttribute("data-complete-now")).toBe(true)
    expect(within(section).queryAllByRole("img")).toHaveLength(0)
    // The badge card above has the medal.
    expect(screen.getByRole("region", { name: "Badge earned" })).toBeTruthy()
  })

  it("one completed earlier: {name} · Completed, no bar", () => {
    render(
      <SessionDone
        saved={saved({ challenges: [sessionChallenge({ value: 14, completed: true })] } as Partial<SessionSaved>)}
        local={null}
      />
    )
    const row = within(block()!).getByRole("link")
    expect(row.textContent).toContain("January Kickoff · Completed")
    expect(within(row).queryByRole("progressbar")).toBeNull()
    expect(row.hasAttribute("data-complete-now")).toBe(false)
  })

  it("no block with none, or for an offline save", () => {
    const { unmount } = render(<SessionDone saved={saved({ challenges: [] } as Partial<SessionSaved>)} local={null} />)
    expect(block()).toBeNull()
    unmount()
    render(<SessionDone saved={null} local={local} />)
    expect(block()).toBeNull()
  })
})
