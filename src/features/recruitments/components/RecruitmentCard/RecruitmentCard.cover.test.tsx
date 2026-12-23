// @vitest-environment jsdom
/**
 * A trial cover that fails to load gives the card the same no-media layout
 * (`cardNoMedia`) as a trial with no cover: no <img>, no alt text.
 */

import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import type { Recruitment } from "../../services/recruitments.api"
import RecruitmentCard from "./RecruitmentCard"

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))
vi.mock("@/shared/services/navigation.service", () => ({
  useNavigation: () => ({ toRecruitment: () => "/r", toProfile: () => "/p" }),
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span /> }))
vi.mock("@/features/messages/components/ShareSheet/ShareSheet", () => ({ default: () => null }))
vi.mock("../RecruitmentSharePreview/RecruitmentSharePreview", () => ({ default: () => null }))
vi.mock("../../hooks/useRecruitments", () => ({
  useToggleSaveRecruitment: () => ({ mutate: vi.fn() }),
}))

const recruitment = (overrides: Partial<Recruitment> = {}) =>
  ({
    id: "rec-1",
    title: "Open Trials",
    short_description: "",
    recruitment_type: "open_trial",
    status: "active",
    visibility: "public",
    city: "Kochi",
    applications_count: 3,
    event_date: "2999-01-01T00:00:00Z",
    application_deadline: "2999-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    organization: { id: "org-1", name: "Dream FC", username: "dreamfc", logo: "" },
    sport: { id: "s1", name: "Football", icon_name: "mdi:soccer" },
    positions: [],
    age_categories: [],
    timezone: "Asia/Kolkata",
    ...overrides,
  }) as unknown as Recruitment

const COVER = {
  file_url: "https://cdn.test/rec/gone.webp",
  thumbnail_url: "https://cdn.test/rec/gone-thumb.webp",
  media_type: "image",
}

beforeEach(() => {
  useAuthStore.setState({ actorType: "user", actorId: null } as never)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("RecruitmentCard cover", () => {
  it("a cover that fails to load renders exactly as no cover", () => {
    const none = render(<RecruitmentCard recruitment={recruitment()} />).container.innerHTML
    cleanup()

    const { container } = render(
      <RecruitmentCard recruitment={recruitment({ cover_media: COVER } as never)} />
    )
    const img = container.querySelector("img")
    expect(img).toBeTruthy()

    fireEvent.error(img!)

    expect(container.querySelector("img")).toBeNull()
    expect(container.innerHTML).toBe(none)
  })

  it("one that failed before hydration falls back on mount", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true)
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0)

    const { container } = render(
      <RecruitmentCard recruitment={recruitment({ cover_media: COVER } as never)} />
    )

    expect(container.querySelector("img")).toBeNull()
  })
})
