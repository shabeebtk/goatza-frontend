// @vitest-environment jsdom

/**
 * A Promoted post follows a like like any other card: the card is drawn from
 * the feed page's `promoted` entry in a real QueryClient, the real PostCard
 * and the real useToggleLike run, and the button and the count move. Before
 * the fix the server answered 200 and the screen still said "Like".
 */

import { QueryClient, QueryClientProvider, useQuery, type InfiniteData } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Post } from "@/features/posts/services/posts.api"
import { ToastProvider } from "@/shared/components/ui/Toast/Toast"
import { useAuthStore } from "@/store/auth.store"

import type { PromotedFeedItem } from "../../types"
import PromotedCard from "./PromotedCard"

const mocks = vi.hoisted(() => ({ toggleLikeApi: vi.fn() }))

vi.mock("@iconify/react", () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/shared/services/navigation.service", () => ({
  useNavigation: () => ({
    toProfile: (u: string) => `/profile/${u}`,
    toSearch: (q: string) => `/search?q=${encodeURIComponent(q)}`,
  }),
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span /> }))
vi.mock("@/features/messages/components/ShareSheet/ShareSheet", () => ({ default: () => null }))
vi.mock("@/features/posts/components/EditPostModal/EditPostModal", () => ({ default: () => null }))
vi.mock("@/features/posts/components/PostLikesModal/PostLikesModal", () => ({ default: () => null }))
vi.mock("@/features/posts/components/PostComments/PostComments", () => ({ default: () => null }))
vi.mock("@/features/posts/components/PostViewer/PostViewer", () => ({ default: () => null }))
vi.mock("@/features/posts/components/PostOptionsSheet/PostOptionsSheet", () => ({
  default: () => null,
}))
vi.mock("@/features/recruitments/components/RecruitmentCard/RecruitmentCard", () => ({
  default: () => null,
}))
vi.mock("@/shared/components/entity/OrgCard/OrgCard", () => ({ default: () => null }))
vi.mock("@/shared/components/entity/UserCard/UserCard", () => ({ default: () => null }))
vi.mock("@/features/connections/components/FollowButton/FollowButton", () => ({
  default: () => null,
}))
vi.mock("@/features/posts/services/posts.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/posts/services/posts.api")>()),
  toggleLikeApi: (...args: unknown[]) => mocks.toggleLikeApi(...args),
}))
vi.mock("../../beacons", () => ({
  usePromotedBeacon: () => ({ attach: () => {}, onClickCapture: () => {} }),
}))

const POST: Post = {
  id: "promo-post",
  content: "Open trials this Sunday",
  post_type: "general",
  visibility: "public",
  likes_count: 2,
  likes_breakdown: { like: 2 },
  comments_count: 0,
  created_at: "2026-11-30T09:00:00Z",
  author: { id: "club-person", username: "kochi_fa", name: "Kochi FA", headline: "" },
  author_type: "user",
  media: [],
  sport: null,
  reaction: { is_reacted: false, type: null },
}

type FeedPage = { results: Post[]; next_cursor: string | null; promoted?: PromotedFeedItem[] }

const FEED_KEY = ["feed", "list", "user:me"]

/** What FeedList does: the card drawn from the query's own promoted entry. */
function FeedPromoted() {
  const { data } = useQuery<InfiniteData<FeedPage>>({
    queryKey: FEED_KEY,
    queryFn: () => new Promise<never>(() => {}),
    enabled: false,
    staleTime: Infinity,
  })
  const promo = data?.pages[0]?.promoted?.[0]
  return promo ? <PromotedCard promo={promo} surface="feed" /> : null
}

beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  })
  useAuthStore.setState({
    user: { id: "me", username: "asha" } as never,
    actorType: "user",
    actorId: null,
  } as never)
  mocks.toggleLikeApi.mockReset()
})

afterEach(() => {
  cleanup()
  // @ts-expect-error — put jsdom back the way it was found.
  delete window.matchMedia
})

describe("a Promoted post in the feed", () => {
  it("is pressed and counted after a like", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    qc.setQueryData<InfiniteData<FeedPage>>(FEED_KEY, {
      pages: [
        {
          results: [],
          next_cursor: null,
          promoted: [
            { boost_id: "boost-1", type: "post", promoted: true, position: 3, item: POST },
          ],
        },
      ],
      pageParams: [undefined],
    })
    mocks.toggleLikeApi.mockResolvedValue({ is_reacted: true })

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <FeedPromoted />
        </ToastProvider>
      </QueryClientProvider>
    )

    const like = screen.getByRole("button", { name: "Like" })
    expect(like.getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("button", { name: "View 2 reactions" })).toBeTruthy()

    await act(async () => {
      fireEvent.click(like)
    })

    await waitFor(() => expect(mocks.toggleLikeApi).toHaveBeenCalled())
    expect(mocks.toggleLikeApi.mock.calls[0][0]).toEqual({ post_id: "promo-post", type: "like" })
    const pressed = await screen.findByRole("button", { name: "Reacted: Like" })
    expect(pressed.getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "View 3 reactions" })).toBeTruthy()
  })
})
