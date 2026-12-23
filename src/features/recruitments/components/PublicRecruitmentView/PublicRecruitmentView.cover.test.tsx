// @vitest-environment jsdom
/**
 * The public page's poster: the trial's first photo (or a clip's poster frame);
 * with none, or one that fails to load, the pitch artwork seeded by the trial,
 * the same shot the in-app card and detail draw. Never a broken image.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"
import PublicRecruitmentView from "./PublicRecruitmentView"

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/r/rec-1",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({
  useToast: () => ({ show: vi.fn() }),
}))
vi.mock("../RecruitmentShareMenu/RecruitmentShareMenu", () => ({
  default: () => null,
}))

const recruitment = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "rec-1",
    title: "Open Trials",
    description: "",
    short_description: "",
    recruitment_type: "open_trial",
    visibility: "public",
    apply_method: "goatza",
    gender: "all",
    experience_level: "",
    application_deadline: "2999-01-01T00:00:00Z",
    event_date: "2999-01-01T00:00:00Z",
    timezone: "Asia/Kolkata",
    is_paid: false,
    fee_amount: null,
    fee_currency: "INR",
    venue_name: "",
    city: "Kochi",
    organization: { id: "org-1", username: "dreamfc", name: "Dream FC", logo: "" },
    sport: { id: "s1", name: "Football", icon_name: "mdi:soccer" },
    positions: [],
    media: [],
    questions: [],
    age_categories: [],
    benefits: [],
    requirements: [],
    eligibility_criteria: [],
    contacts: [],
    sessions: [],
    is_accepting_applications: true,
    ...overrides,
  }) as never

const renderView = (overrides: Record<string, unknown>) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PublicRecruitmentView recruitmentId="rec-1" recruitment={recruitment(overrides)} />
    </QueryClientProvider>
  )

beforeEach(() => {
  useAuthStore.setState({ isLoading: false, isAuthenticated: false } as never)
})

afterEach(cleanup)

const PHOTO = "https://media.goatza.test/rec/photo-0.webp"
const photo = { id: "m1", media_type: "image", file_url: PHOTO, public_id: "p", thumbnail_url: "", duration: null, order: 0 }
const heroArt = (container: HTMLElement) => container.querySelector("header [data-default-art='poster']")

describe("PublicRecruitmentView's poster", () => {
  it("no media draws the pitch artwork", () => {
    const { container } = renderView({ media: [] })
    expect(heroArt(container)).toBeTruthy()
  })

  it("a clip with no poster frame draws the artwork, never the video file as an image", () => {
    const { container } = renderView({
      media: [{ ...photo, media_type: "video", file_url: "https://media.goatza.test/rec/clip.mp4", thumbnail_url: "" }],
    })
    expect(heroArt(container)).toBeTruthy()
    expect(container.querySelector("img[src$='.mp4']")).toBeNull()
  })

  it("a photo draws no artwork", () => {
    const { container } = renderView({ media: [photo] })
    expect(container.querySelector(`img[src='${PHOTO}']`)).toBeTruthy()
    expect(container.querySelector("[data-default-art]")).toBeNull()
  })

  it("a photo that fails to load falls back to the artwork", () => {
    const { container } = renderView({ media: [photo] })
    fireEvent.error(container.querySelector(`img[src='${PHOTO}']`)!)
    expect(container.querySelector(`img[src='${PHOTO}']`)).toBeNull()
    expect(heroArt(container)).toBeTruthy()
  })
})
