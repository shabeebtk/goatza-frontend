// @vitest-environment jsdom
/**
 * The compact row (`layout="row"`): a second LAYOUT of the same card. What is
 * pinned is that it shows what the poster shows, worked out by the same code:
 * the same pill, the same action and link, the same save / share rules, the
 * same owner count, and a draft hidden from a viewer. And what is its own: a
 * 76x95 thumb that is the cover's thumbnail, or a calendar tile for the trial
 * day read in the VENUE's zone, or "Apply by" with only a deadline.
 */

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import type { Recruitment, TrialSession } from "../../services/recruitments.api"
import RecruitmentCard from "./RecruitmentCard"
import RecruitmentCardSkeleton from "./RecruitmentCardSkeleton"

const mocks = vi.hoisted(() => ({ toggle: vi.fn() }))

vi.mock("@iconify/react", () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@/shared/services/navigation.service", () => ({
  useNavigation: () => ({
    toRecruitment: (id: string) => `/recruitments/${id}`,
    toProfile: (username: string) => `/organization/profile/${username}`,
  }),
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span data-avatar="" /> }))
vi.mock("@/features/messages/components/ShareSheet/ShareSheet", () => ({ default: () => null }))
vi.mock("../RecruitmentSharePreview/RecruitmentSharePreview", () => ({ default: () => null }))
vi.mock("../../hooks/useRecruitments", () => ({
  useToggleSaveRecruitment: () => ({ mutate: mocks.toggle }),
}))

const session = (overrides: Partial<TrialSession>): TrialSession => ({
  id: "s",
  title: "",
  date: "2999-01-12",
  start_time: "09:00:00",
  end_time: null,
  is_cancelled: false,
  venue_name: "Corporation Stadium",
  venue_link: "",
  city: "Kannur",
  latitude: null,
  longitude: null,
  ...overrides,
})

const recruitment = (overrides: Partial<Recruitment> & Record<string, unknown> = {}) =>
  ({
    id: "rec-1",
    title: "U17 Selection Trials",
    short_description: "",
    recruitment_type: "open_trial",
    status: "active",
    visibility: "public",
    city: "Kochi",
    applications_count: 3,
    event_date: "2999-01-09T20:00:00Z",
    application_deadline: "2999-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    organization: { id: "org-1", name: "Dream FC", username: "dreamfc", logo: "" },
    sport: { id: "s1", name: "Football", icon_name: "mdi:soccer" },
    positions: [],
    age_categories: [],
    is_paid: false,
    timezone: "Asia/Kolkata",
    ...overrides,
  }) as unknown as Recruitment

const COVER = {
  file_url: "https://cdn.test/rec/full.webp",
  thumbnail_url: "https://cdn.test/rec/thumb.webp",
  media_type: "image",
}

const asViewer = () => useAuthStore.setState({ actorType: "user", actorId: null } as never)
const asOwner = () => useAuthStore.setState({ actorType: "organization", actorId: "org-1" } as never)

const row = (r: Recruitment, props: { index?: number } = {}) =>
  render(<RecruitmentCard recruitment={r} layout="row" {...props} />)

/** The tile's words, in order ("Sat12Jan"), or null with a cover. */
const tileText = (container: HTMLElement) =>
  container.querySelector("[data-default-art='tile']")?.textContent ?? null

beforeEach(asViewer)

afterEach(() => {
  cleanup()
  mocks.toggle.mockReset()
  vi.restoreAllMocks()
})

describe("RecruitmentCard layout", () => {
  it("is the poster by default: every caller that says nothing is unchanged", () => {
    const { container } = render(<RecruitmentCard recruitment={recruitment()} />)
    expect(container.querySelector("[data-default-art='poster']")).toBeTruthy()
    expect(container.querySelector("[data-default-art='tile']")).toBeNull()
  })

  it("is the compact row with layout='row'", () => {
    const { container } = row(recruitment())
    expect(container.querySelector("[data-default-art='tile']")).toBeTruthy()
    expect(container.querySelector("[data-default-art='poster']")).toBeNull()
  })
})

describe("the row's thumb", () => {
  it("is the cover's thumbnail when there is one, with no artwork", () => {
    const { container } = row(recruitment({ cover_media: COVER } as never), { index: 0 })
    const img = container.querySelector("img")!
    // The row never upgrades to the full file: 76px is less than the thumb.
    expect(img.getAttribute("src")).toBe(COVER.thumbnail_url)
    expect(img.getAttribute("loading")).toBe("eager")
    expect(container.querySelector("[data-default-art]")).toBeNull()
    // With a cover the date is written on the facts line instead.
    expect(screen.getByText("Thu 10 Jan")).toBeTruthy()
  })

  it("a cover that fails to load becomes the date tile", () => {
    const { container } = row(recruitment({ cover_media: COVER } as never))
    fireEvent.error(container.querySelector("img")!)
    expect(container.querySelector("img")).toBeNull()
    expect(tileText(container)).toBe("Thu10Jan")
  })

  it("is a calendar tile for the FIRST LIVE session, skipping a cancelled one", () => {
    const { container } = row(
      recruitment({
        sessions: [
          session({ id: "a", date: "2999-01-09", is_cancelled: true }),
          session({ id: "c", date: "2999-01-20" }),
          session({ id: "b", date: "2999-01-12" }),
        ],
      })
    )
    expect(tileText(container)).toBe("Sat12Jan")
  })

  it("reads the day in the VENUE's zone, not the viewer's or UTC", () => {
    // 20:00 UTC on the 9th is 01:30 on the 10th in Kochi, 20:00 on the 9th in London.
    const kochi = row(recruitment({ event_date: "2999-01-09T20:00:00Z", timezone: "Asia/Kolkata" }))
    expect(tileText(kochi.container)).toBe("Thu10Jan")
    cleanup()
    const london = row(recruitment({ event_date: "2999-01-09T20:00:00Z", timezone: "Europe/London" }))
    expect(tileText(london.container)).toBe("Wed9Jan")
  })

  it("says APPLY BY over the deadline when only a deadline exists", () => {
    const { container } = row(
      recruitment({ event_date: "" as never, application_deadline: "2999-03-05T10:00:00Z" })
    )
    expect(tileText(container)).toBe("Apply by5Mar")
  })

  it("draws the sport's icon in white when there is no date at all", () => {
    const { container } = row(recruitment({ event_date: "" as never, application_deadline: "" as never }))
    const tile = container.querySelector("[data-default-art='tile']")!
    expect(tile.querySelector("[data-icon='mdi:soccer']")).toBeTruthy()
    expect(tile.textContent).toBe("")
  })

  it("is hidden from screen readers, and the date is still WRITTEN for them", () => {
    const { container } = row(recruitment({ sessions: [session({ date: "2999-01-12" })] }))
    const tile = container.querySelector("[data-default-art='tile']")!
    expect(tile.closest("[aria-hidden='true']")).toBeTruthy()
    // Not printed twice on screen: the facts line carries it visually hidden.
    const written = screen.getByText("Sat 12 Jan")
    expect(written.closest("[aria-hidden='true']")).toBeNull()
    expect(written.className).toMatch(/srOnly/)
  })
})

describe("the row's words", () => {
  it("the title is the link, labelling the row, and no button is inside it", () => {
    row(recruitment({ can_share: true }))
    const title = screen.getByRole("heading", { level: 3, name: "U17 Selection Trials" })
    const link = title.closest("a")!
    expect(link.getAttribute("href")).toBe("/recruitments/rec-1")
    expect(screen.getByRole("article").getAttribute("aria-labelledby")).toBe(title.id)
    for (const button of screen.getAllByRole("button")) expect(button.closest("a")).toBeNull()
  })

  it("names the org with a link to its page", () => {
    row(recruitment())
    expect(screen.getByRole("link", { name: /Dream FC/ }).getAttribute("href")).toBe(
      "/organization/profile/dreamfc"
    )
  })

  it.each([
    ["Live", {}],
    ["Closed", { status: "closed" }],
    ["Ended", { status: "closed", is_trial_over: true }],
  ] as const)("shows the %s pill the poster shows", (label, overrides) => {
    row(recruitment(overrides as Partial<Recruitment>))
    expect(screen.getByText(label)).toBeTruthy()
    cleanup()
    render(<RecruitmentCard recruitment={recruitment(overrides as Partial<Recruitment>)} />)
    expect(screen.getByText(label)).toBeTruthy()
  })

  it("shows the closing countdown pill a few days out", () => {
    const soon = new Date(Date.now() + 2.5 * 864e5).toISOString()
    row(recruitment({ application_deadline: soon }))
    expect(screen.getByText(/^(\d+ days left|1 day left|Last day)$/)).toBeTruthy()
  })

  it("keeps the eligibility badge and Best match beside the pill", () => {
    row(
      recruitment({
        match: {
          is_eligible: true,
          eligibility_badge: "Eligible",
          sport_match: "primary",
          position_match: true,
          matched_positions: [],
        },
      } as never)
    )
    expect(screen.getByText("Eligible")).toBeTruthy()
    expect(screen.getByText("Best match")).toBeTruthy()
  })
})

describe("the row's controls", () => {
  const save = () => screen.queryByRole("button", { name: /Save recruitment|Remove from saved/ })

  it("a viewer can save, and the button says whether it is saved", () => {
    row(recruitment())
    expect(save()!.getAttribute("aria-pressed")).toBe("false")
    fireEvent.click(save()!)
    expect(mocks.toggle).toHaveBeenCalledTimes(1)
    cleanup()

    row(recruitment({ is_saved: true }))
    expect(save()!.getAttribute("aria-label")).toBe("Remove from saved")
    expect(save()!.getAttribute("aria-pressed")).toBe("true")
  })

  it("the owner gets no save button: saving your own posting is meaningless", () => {
    asOwner()
    row(recruitment())
    expect(save()).toBeNull()
  })

  it("share is there only while it can be shared", () => {
    row(recruitment({ can_share: true }))
    expect(screen.getByRole("button", { name: "Share recruitment" })).toBeTruthy()
    cleanup()
    row(recruitment({ can_share: false }))
    expect(screen.queryByRole("button", { name: "Share recruitment" })).toBeNull()
  })

  it.each([
    ["viewer, open", asViewer, {}, "Apply"],
    ["viewer, closed", asViewer, { status: "closed" }, "View"],
    ["viewer, over", asViewer, { status: "closed", is_trial_over: true }, "View"],
    ["owner", asOwner, {}, "Manage"],
    ["owner, over", asOwner, { is_trial_over: true }, "Results"],
  ] as const)("the action is the poster's (%s)", (_case, actor, overrides, label) => {
    actor()
    const r = recruitment(overrides as Partial<Recruitment>)

    const posterView = render(<RecruitmentCard recruitment={r} />)
    const posterAction = within(posterView.container).getAllByRole("link").find((a) => a.textContent === label)!
    const posterHref = posterAction.getAttribute("href")
    cleanup()

    row(r)
    const action = screen.getAllByRole("link").find((a) => a.textContent === label)!
    expect(action).toBeTruthy()
    expect(action.getAttribute("href")).toBe(posterHref)
    expect(action.getAttribute("href")).toBe("/recruitments/rec-1")
    // It reads with the trial's name, not as a bare "Apply".
    expect(action.getAttribute("aria-describedby")).toBe("rec-title-rec-1")
  })
})

describe("the counts", () => {
  it("the owner reads its applicants, first and strong", () => {
    asOwner()
    row(recruitment({ applications_count: 3 }))
    const count = screen.getByText("3 applicants")
    // Emphasis is the type's weight (metaStrong), first on the meta line.
    expect(count.className).toMatch(/metaStrong/)
    expect(count.parentElement?.firstElementChild).toBe(count)
    cleanup()
    row(recruitment({ applications_count: 0 }))
    expect(screen.getByText("0 applicants")).toBeTruthy()
  })

  it("a viewer reads how many applied, and nothing at none", () => {
    row(recruitment({ applications_count: 12 }))
    expect(screen.getByText("12 applied")).toBeTruthy()
    cleanup()
    row(recruitment({ applications_count: 0 }))
    expect(screen.queryByText(/applied/)).toBeNull()
  })
})

describe("drafts", () => {
  it("a viewer never sees a draft, in either layout", () => {
    const draft = recruitment({ status: "draft" })
    expect(row(draft).container.innerHTML).toBe("")
    cleanup()
    expect(render(<RecruitmentCard recruitment={draft} />).container.innerHTML).toBe("")
  })

  it("the owner sees its draft as a row with the Draft pill", () => {
    asOwner()
    const { container } = row(recruitment({ status: "draft" }))
    expect(screen.getByText("Draft")).toBeTruthy()
    expect(container.querySelector("article")!.className).toMatch(/draft/)
  })
})

describe("RecruitmentCardSkeleton", () => {
  it("draws the poster's placeholder by default", () => {
    const { container } = render(<RecruitmentCardSkeleton />)
    expect(container.querySelector("[data-layout='row']")).toBeNull()
  })

  it("draws the row's placeholder for a row list", () => {
    const { container } = render(<RecruitmentCardSkeleton layout="row" />)
    expect(container.querySelector("[data-layout='row']")).toBeTruthy()
  })
})
