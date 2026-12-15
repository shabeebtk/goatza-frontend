// @vitest-environment jsdom
/**
 * "Finish your profile" on Home. Six things, "N of 6 done" with a bar, only
 * the undone ones listed. Nothing while anything loads or fails, nothing once
 * all six are done, nothing after "Hide" — for that user only.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

type Q = { data?: unknown; isLoading: boolean; isError: boolean }
const q = vi.hoisted(() => ({
  profile: {} as Q,
  career: {} as Q,
  highlights: {} as Q,
  training: {} as Q,
  matches: {} as Q,
  calls: 0,
}))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}))
vi.mock("@/features/profile/hooks/useProfileQueries", () => ({
  useMyProfile: () => {
    q.calls += 1
    return q.profile
  },
}))
vi.mock("@/features/career/hooks/useCareerQueries", () => ({ useUserCareer: () => q.career }))
vi.mock("@/features/highlights/hooks/useHighlights", () => ({ useHighlights: () => q.highlights }))
vi.mock("@/features/training/hooks/useTraining", () => ({ useTrainingHome: () => q.training }))
vi.mock("@/features/matchDiary/hooks/useMatchDiary", () => ({ useMatchSummary: () => q.matches }))

import FinishProfileCard from "./FinishProfileCard"
import { finishProfileHiddenKey, resetFinishProfileHiddenForTests } from "../../profileChecklist"

const ok = (data: unknown): Q => ({ data, isLoading: false, isError: false })

const halfDone = () => {
  q.profile = ok({ profile_photo: "https://media/p.webp", headline: "Winger", about: "" })
  q.career = ok({ count: 1 })
  q.highlights = ok({ count: 0 })
  q.training = ok({ recent: [] })
  q.matches = ok({ total_matches: 0 })
}

const signIn = (id: string) =>
  useAuthStore.setState({ user: { id, username: `user_${id}`, role: "player" }, actorType: "user" } as never)

beforeEach(() => {
  localStorage.clear()
  resetFinishProfileHiddenForTests()
  q.calls = 0
  halfDone()
  signIn("u1")
})

afterEach(cleanup)

describe("FinishProfileCard", () => {
  it("shows N of 6 done, a bar, and only what is left", async () => {
    render(<FinishProfileCard />)

    expect(await screen.findByText("3 of 6 done")).toBeTruthy()
    const bar = screen.getByRole("progressbar")
    expect(bar.getAttribute("aria-valuenow")).toBe("3")
    expect(bar.getAttribute("aria-valuemax")).toBe("6")
    expect(screen.getByText("Upload a highlight").closest("a")?.getAttribute("href")).toBe("/highlights/manage")
    expect(screen.queryByText("Add a profile photo")).toBeNull()
  })

  it("renders nothing while anything is loading", async () => {
    q.training = { isLoading: true, isError: false }
    const { container } = render(<FinishProfileCard />)

    await act(async () => {})
    expect(container.innerHTML).toBe("")
  })

  it("renders nothing when a read failed (unknown is never 'not done')", async () => {
    q.matches = { isLoading: false, isError: true }
    const { container } = render(<FinishProfileCard />)

    await act(async () => {})
    expect(container.innerHTML).toBe("")
  })

  it("renders nothing when all six are done", async () => {
    q.highlights = ok({ count: 1 })
    q.training = ok({ recent: [{ id: "s1" }] })
    q.matches = ok({ total_matches: 2 })
    const { container } = render(<FinishProfileCard />)

    await act(async () => {})
    expect(container.innerHTML).toBe("")
  })

  it("Hide removes it and remembers it for this user only", async () => {
    const { container, unmount } = render(<FinishProfileCard />)
    fireEvent.click(await screen.findByRole("button", { name: "Hide" }))

    expect(container.innerHTML).toBe("")
    expect(localStorage.getItem(finishProfileHiddenKey("u1"))).toBe("1")
    unmount()

    // Another account on the same phone still sees its own card.
    signIn("u2")
    render(<FinishProfileCard />)
    expect(await screen.findByText("3 of 6 done")).toBeTruthy()
  })

  it("a hidden card makes no requests", async () => {
    localStorage.setItem(finishProfileHiddenKey("u1"), "1")
    render(<FinishProfileCard />)

    await act(async () => {})
    expect(q.calls).toBe(0)
  })
})
