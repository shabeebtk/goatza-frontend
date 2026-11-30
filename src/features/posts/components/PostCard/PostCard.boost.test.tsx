// @vitest-environment jsdom

/**
 * PostCard and boosts: the ⋯ sheet is handed a boost option only for the
 * viewer's own PUBLIC post (or their club's, with billing.manage), and nothing
 * about boosts is asked before the sheet opens; a Promoted card says so in its
 * header instead of "Suggested".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import PostCard from "./PostCard"
import { ToastProvider } from "@/shared/components/ui/Toast/Toast"
import type { Post } from "@/features/posts/services/posts.api"
import { useAuthStore } from "@/store/auth.store"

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
vi.mock("@/features/posts/hooks/usePostMutations", () => ({
    useToggleLike: () => ({ mutate: vi.fn(), isPending: false }),
    useToggleSave: () => ({ mutate: vi.fn(), isPending: false }),
}))
const sheetProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }))
vi.mock("@/features/posts/components/PostOptionsSheet/PostOptionsSheet", () => ({
    default: (props: Record<string, unknown>) => {
        sheetProps.last = props
        return <div role="dialog" aria-label="Post options" />
    },
}))
const boostsApi = vi.hoisted(() => ({
    getBoostPricesApi: vi.fn(),
    getBoostForTargetApi: vi.fn(),
}))
vi.mock("@/features/boosts/services/boosts.api", () => boostsApi)

const MINE: Post = {
    id: "post-mine",
    content: "Match day highlights from Sunday",
    post_type: "general",
    visibility: "public",
    likes_count: 0,
    likes_breakdown: {},
    comments_count: 0,
    created_at: new Date().toISOString(),
    author: { id: "me", username: "asha", name: "Asha", headline: "" },
    author_type: "user",
    media: [],
    sport: null,
    reaction: { is_reacted: false, type: null },
}

function renderCard(post: Post, promoted = false) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
        <QueryClientProvider client={qc}>
            <ToastProvider>
                <PostCard post={post} queryParams={{}} promoted={promoted} />
            </ToastProvider>
        </QueryClientProvider>
    )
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
    sheetProps.last = null
    useAuthStore.setState({
        user: { id: "me", username: "asha" } as never,
        actorType: "user",
        actorId: null,
    } as never)
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    // @ts-expect-error — put jsdom back the way it was found.
    delete window.matchMedia
})

describe("the ⋯ sheet's boost option", () => {
    it("is handed over for your own public post, and nothing is asked before it opens", () => {
        renderCard(MINE)
        expect(screen.queryByRole("dialog")).toBeNull()
        expect(boostsApi.getBoostPricesApi).not.toHaveBeenCalled()
        expect(boostsApi.getBoostForTargetApi).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole("button", { name: "More options" }))
        expect(screen.getByRole("dialog", { name: "Post options" })).toBeTruthy()
        expect(sheetProps.last?.boost).toEqual({
            account: { kind: "person" },
            preview: { name: "Match day highlights from Sunday", subtitle: "Asha", image: "" },
        })
    })

    it("is not offered for a followers-only post", () => {
        renderCard({ ...MINE, visibility: "followers" })
        fireEvent.click(screen.getByRole("button", { name: "More options" }))
        expect(sheetProps.last?.boost).toBeUndefined()
    })

    it("is not offered for someone else's post", () => {
        renderCard({ ...MINE, author: { ...MINE.author, id: "someone" } })
        fireEvent.click(screen.getByRole("button", { name: "More options" }))
        expect(sheetProps.last?.boost).toBeUndefined()
    })
})

describe("the Promoted label", () => {
    it("replaces Suggested in a promoted card's header", () => {
        renderCard({ ...MINE, feed_source: "trending" } as Post, true)
        expect(screen.getByLabelText("Promoted")).toBeTruthy()
        expect(screen.queryByText("Suggested")).toBeNull()
    })

    it("is absent on an ordinary card", () => {
        renderCard({ ...MINE, feed_source: "trending" } as Post)
        expect(screen.queryByLabelText("Promoted")).toBeNull()
        expect(screen.getByText("Suggested")).toBeTruthy()
    })
})
