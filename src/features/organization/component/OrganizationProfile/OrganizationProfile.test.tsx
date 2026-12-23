// @vitest-environment jsdom

/**
 * The verified badge. The org's tick shows on this page and nowhere else, and
 * staff set it from the Django admin, so whether it renders is the whole contract.
 * The popover is what tells a reader what the tick means.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

import OrgProfile from "./OrganizationProfile"

vi.mock("@iconify/react", () => ({
    Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

vi.mock("next/link", () => ({
    default: ({ href, children }: { href: string; children: React.ReactNode }) => (
        <a href={href}>{children}</a>
    ),
}))

// The ?edit= hook (the page hub's links) reads the router.
vi.mock("next/navigation", () => ({
    usePathname: () => "/organization/admin/org-1/profile",
    useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

vi.mock("@/shared/services/navigation.service", () => ({
    useNavigation: () => ({ toMessage: () => "/m", toNetwork: () => "/n" }),
}))

vi.mock("@/features/profile/context/PublicProfileContext", () => ({
    usePublicProfile: () => null,
}))

const orgDetail = vi.fn()

vi.mock("@/features/organization/hooks/useOrganizations", () => ({
    useOrgDetail: () => orgDetail(),
    useFollowOrg: () => ({
        follow: { mutate: vi.fn(), isPending: false },
        unfollow: { mutate: vi.fn(), isPending: false },
    }),
}))

// Everything below the header is somebody else's feature, and each would drag
// its own queries in for a test about one badge.
vi.mock("@/features/profile/components/ProfileShareMenu/ProfileShareMenu", () => ({
    default: () => null,
}))
vi.mock("@/features/moderation/components/BlockedProfileBanner/BlockedProfileBanner", () => ({
    default: () => null,
}))
vi.mock("../OrgPhotoEditModal/OrgPhotoEditModal", () => ({ default: () => null }))
vi.mock("../EditOrgProfileModal/EditOrgProfileModal", () => ({ default: () => null }))
vi.mock("@/features/posts/components/PostsList/PostsList.tsx", () => ({ default: () => null }))
vi.mock("@/features/squads/components/OrgSquadsSection/OrgSquadsSection", () => ({
  default: () => null,
}))
vi.mock("@/features/posts/components/CreatePostModal/CreatePostModal", () => ({ default: () => null }))
vi.mock("@/features/recruitments/components/RecruitmentsList/RecruitmentsList", () => ({
    default: () => null,
}))
// The page read. No answer keeps the body as it was, which is what these
// tests are about; the page's sections have their own.
vi.mock("@/features/orgPage/hooks/usePageShowcase", () => ({
    usePageShowcase: () => ({ data: undefined }),
    usePublicPageShowcase: () => ({ data: undefined }),
}))

const makeOrg = (overrides = {}) => ({
    id: "org-1",
    name: "Thalassery United",
    username: "thalassery",
    type: "club",
    level: "",
    logo: "",
    cover_image: "",
    headline: "",
    description: "",
    website: "",
    followers_count: 0,
    following_count: 0,
    posts_count: 0,
    is_verified: true,
    sports: [],
    locations: [],
    relationship: null,
    ...overrides,
})

const renderProfile = (org = makeOrg()) => {
    orgDetail.mockReturnValue({ data: org, isLoading: false, isError: false })
    return render(<OrgProfile orgId="org-1" />)
}

const badge = () =>
    screen.getByRole("button", { name: "Verified organization" })

afterEach(() => {
    cleanup()
    orgDetail.mockReset()
})

// No type or level badge any more (removed on purpose): managers still set
// both, the page just doesn't show them. Nor is any branch tagged Primary.
describe("no type or level badge", () => {
    it.each(["club", "team", "academy"])("shows no type for a %s page", (type) => {
        const { container } = renderProfile(makeOrg({ type, level: "semi_professional" }))

        expect(screen.getByRole("heading", { name: /Thalassery United/ })).toBeTruthy()
        expect(container.textContent).not.toMatch(/\b(club|team|academy)\b/i)
        expect(container.textContent).not.toMatch(/semi-pro|professional/i)
    })

    it("never tags a branch Primary", () => {
        const location = {
            id: "loc-1", name: "Thana Turf", address: "Thana Road", city: "Kannur",
            state: "Kerala", country_code: "IN", latitude: null, longitude: null, is_primary: true,
        }
        const { container } = renderProfile(makeOrg({ locations: [location] }))

        expect(screen.getAllByText(/Thana Turf|Kannur/).length).toBeGreaterThan(0)
        expect(container.textContent).not.toMatch(/primary/i)
    })

    it("leaves out a type it does not know, from an old cached page", () => {
        const { container } = renderProfile(makeOrg({ type: "school" }))

        expect(screen.getByRole("heading", { name: /Thalassery United/ })).toBeTruthy()
        expect(container.textContent).not.toMatch(/school/i)
        expect(container.textContent).not.toContain("undefined")
    })
})

describe("the verified badge", () => {
    it("shows when the organization is verified", () => {
        renderProfile()

        expect(badge().tagName).toBe("BUTTON")
        expect(badge().getAttribute("type")).toBe("button")
    })

    it("does not show when it is not", () => {
        renderProfile(makeOrg({ is_verified: false }))

        expect(
            screen.queryByRole("button", { name: "Verified organization" })
        ).toBeNull()
        expect(screen.queryByText("Verified")).toBeNull()
    })
})

describe("the popover", () => {
    const popover = () => screen.queryByRole("tooltip")

    it("opens on a tap and says what the tick means", () => {
        renderProfile()
        expect(popover()).toBeNull()

        fireEvent.click(badge())

        expect(screen.getByText("Verified by Goatza")).toBeTruthy()
        expect(
            screen.getByText("Goatza has confirmed this organization is genuine.")
        ).toBeTruthy()
    })

    it("opens on keyboard focus", () => {
        renderProfile()

        fireEvent.focus(badge())

        expect(popover()).toBeTruthy()
    })

    it("does not open on the focus a press causes, so a tap does not open then shut it", () => {
        renderProfile()

        fireEvent.pointerDown(badge())
        fireEvent.focus(badge())
        expect(popover()).toBeNull()

        fireEvent.click(badge())
        expect(popover()).toBeTruthy()
    })

    it("closes on an outside tap, but not on a tap inside it", async () => {
        renderProfile()
        fireEvent.click(badge())

        fireEvent.pointerDown(popover() as HTMLElement)
        expect(popover()).toBeTruthy()

        fireEvent.pointerDown(document.body)
        // It fades out before it unmounts.
        await waitFor(() => expect(popover()).toBeNull())
    })

    it("closes on Esc", async () => {
        renderProfile()
        fireEvent.click(badge())

        fireEvent.keyDown(document, { key: "Escape" })

        expect(badge().getAttribute("aria-expanded")).toBe("false")
        await waitFor(() => expect(popover()).toBeNull())
    })

    it("closes on scroll", async () => {
        renderProfile()
        fireEvent.click(badge())

        fireEvent.scroll(window)

        expect(badge().getAttribute("aria-expanded")).toBe("false")
        await waitFor(() => expect(popover()).toBeNull())
    })
})

describe("the cover", () => {
    const COVER = "https://cdn.test/orgs/cover.webp"
    const coverImg = (container: HTMLElement) => container.querySelector(`img[src='${COVER}']`)

    it("no cover draws the pitch artwork in its place", () => {
        const { container } = renderProfile()
        expect(container.querySelector("[data-default-art='cover']")).toBeTruthy()
    })

    it("a cover photo draws no artwork", () => {
        const { container } = renderProfile(makeOrg({ cover_image: COVER }))
        expect(coverImg(container)).toBeTruthy()
        expect(container.querySelector("[data-default-art]")).toBeNull()
    })

    it("a cover photo that fails to load falls back to the artwork", () => {
        const { container } = renderProfile(makeOrg({ cover_image: COVER }))
        fireEvent.error(coverImg(container)!)
        expect(coverImg(container)).toBeNull()
        expect(container.querySelector("[data-default-art='cover']")).toBeTruthy()
    })
})

describe("the Pro badge", () => {
    const proBadge = () => screen.queryByRole("img", { name: "Goatza Pro" })

    it("is on the page's own logo, and is not the verified tick", () => {
        renderProfile(makeOrg({ is_pro: true, is_verified: false }))

        expect(proBadge()).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Verified organization" })).toBeNull()
    })

    it("is not there for a verified organization without it", () => {
        renderProfile()

        expect(badge()).toBeTruthy()
        expect(proBadge()).toBeNull()
    })
})
