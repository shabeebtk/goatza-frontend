// @vitest-environment jsdom

/**
 * A Promoted post is drawn from its feed page's `promoted[i].item`, so every
 * post mutation has to reach that entry too: a like, a comment count, an edit,
 * a delete and a save. `mapPostsInPage` is the one helper; these pin that each
 * updater goes through it and that nothing unchanged is copied.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider, type InfiniteData } from "@tanstack/react-query"
import type { ReactNode } from "react"

import type { PromotedFeedItem } from "@/features/boosts/types"
import {
    mapPostsInPage,
    removePostFromAllLists,
    updatePostInAllLists,
    useToggleLike,
    useToggleSave,
} from "./usePostMutations"
import type { Post } from "../services/posts.api"

const mocks = vi.hoisted(() => ({
    toggleLikeApi: vi.fn(),
    savePostApi: vi.fn(),
    show: vi.fn(),
}))
vi.mock("../services/posts.api", () => ({
    toggleLikeApi: (...args: unknown[]) => mocks.toggleLikeApi(...args),
    savePostApi: (...args: unknown[]) => mocks.savePostApi(...args),
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({
    useToast: () => ({ show: mocks.show }),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

// ── Fixtures ──────────────────────────────────────────────────

function makePost(id: string): Post {
    return {
        id,
        content: `Post ${id}`,
        post_type: "general",
        visibility: "public",
        likes_count: 2,
        likes_breakdown: { like: 2 },
        comments_count: 0,
        created_at: "2026-11-30T09:00:00Z",
        author: { id: "u1", username: "riya", name: "Riya", headline: "" },
        author_type: "user",
        media: [],
        sport: null,
        reaction: { is_reacted: false, type: null },
        is_saved: false,
    }
}

function promotedPost(post: Post, boostId = "boost-1"): PromotedFeedItem {
    return { boost_id: boostId, type: "post", promoted: true, position: 3, item: post }
}

function promotedTrial(): PromotedFeedItem {
    return {
        boost_id: "boost-trial",
        type: "trial",
        promoted: true,
        position: 3,
        item: { id: "trial-1", title: "U17 Trial", is_saved: false },
    }
}

type FeedPage = { results: Post[]; next_cursor: string | null; promoted?: PromotedFeedItem[] }
type FeedPages = InfiniteData<FeedPage>

const FEED_KEY = ["feed", "list", "user:u1"]

function seedFeed(qc: QueryClient, pages: FeedPage[]) {
    qc.setQueryData<FeedPages>(FEED_KEY, { pages, pageParams: pages.map(() => undefined) })
}

function feed(qc: QueryClient): FeedPages {
    return qc.getQueryData<FeedPages>(FEED_KEY)!
}

function promotedItem(qc: QueryClient, page = 0, index = 0): Post {
    return feed(qc).pages[page].promoted![index].item as Post
}

let qc: QueryClient

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    for (const mock of Object.values(mocks)) mock.mockReset()
})

afterEach(() => {
    cleanup()
})

// ── The tests ─────────────────────────────────────────────────

describe("post mutations reach a page's Promoted entries", () => {
    it("a like on a post that is ONLY promoted updates its reaction and count", async () => {
        seedFeed(qc, [
            {
                results: [makePost("organic")],
                next_cursor: null,
                promoted: [promotedPost(makePost("promo"))],
            },
        ])
        mocks.toggleLikeApi.mockResolvedValue({ is_reacted: true })

        const { result } = renderHook(() => useToggleLike(), { wrapper })
        await act(async () => {
            result.current.mutate({ post_id: "promo", type: "like" })
        })
        await waitFor(() => expect(mocks.toggleLikeApi).toHaveBeenCalled())

        const item = promotedItem(qc)
        expect(item.reaction).toEqual({ is_reacted: true, type: "like" })
        expect(item.likes_count).toBe(3)
        expect(item.likes_breakdown).toEqual({ like: 3 })
        // The organic post next to it was not this one.
        expect(feed(qc).pages[0].results[0].likes_count).toBe(2)
    })

    it("a post in both results and promoted is updated in both", () => {
        const post = makePost("both")
        seedFeed(qc, [{ results: [post], next_cursor: null, promoted: [promotedPost(post)] }])

        updatePostInAllLists(qc, "both", (p) => ({ ...p, comments_count: p.comments_count + 1 }))

        expect(feed(qc).pages[0].results[0].comments_count).toBe(1)
        expect(promotedItem(qc).comments_count).toBe(1)
    })

    it("removePostFromAllLists drops the promoted entry and keeps the others", () => {
        const trial = promotedTrial()
        seedFeed(qc, [
            {
                results: [makePost("organic")],
                next_cursor: null,
                promoted: [promotedPost(makePost("gone")), trial],
            },
        ])

        removePostFromAllLists(qc, "gone")

        const promoted = feed(qc).pages[0].promoted!
        expect(promoted).toHaveLength(1)
        // By value: the entry moved to index 0, and React Query's structural
        // sharing rebuilds an entry whose index changed.
        expect(promoted[0]).toEqual(trial)
        expect(feed(qc).pages[0].results.map((p) => p.id)).toEqual(["organic"])
    })

    it("the save flip reaches a promoted post", async () => {
        seedFeed(qc, [
            { results: [], next_cursor: null, promoted: [promotedPost(makePost("promo"))] },
        ])
        mocks.savePostApi.mockResolvedValue({ is_saved: true })

        const { result } = renderHook(() => useToggleSave(), { wrapper })
        await act(async () => {
            result.current.mutate({ post_id: "promo" })
        })
        await waitFor(() => expect(mocks.savePostApi).toHaveBeenCalled())

        expect(promotedItem(qc).is_saved).toBe(true)
    })

    it("pages without promoted, and posts nobody touched, keep their reference", () => {
        const untouched = makePost("untouched")
        const trial = promotedTrial()
        const plainPage: FeedPage = { results: [makePost("later")], next_cursor: null }
        seedFeed(qc, [
            {
                results: [untouched],
                next_cursor: "c1",
                promoted: [promotedPost(makePost("promo")), trial],
            },
            plainPage,
        ])
        const before = feed(qc)

        updatePostInAllLists(qc, "promo", (p) => ({ ...p, likes_count: 9 }))

        const after = feed(qc)
        expect(after).not.toBe(before)
        expect(after.pages[1]).toBe(before.pages[1])
        expect("promoted" in after.pages[1]).toBe(false)
        expect(after.pages[0].results).toBe(before.pages[0].results)
        expect(after.pages[0].results[0]).toBe(untouched)
        expect(after.pages[0].promoted![1]).toBe(trial)
        expect(promotedItem(qc).likes_count).toBe(9)
    })

    it("an update that matches nothing leaves the cache as it was", () => {
        seedFeed(qc, [
            { results: [makePost("a")], next_cursor: null, promoted: [promotedPost(makePost("b"))] },
        ])
        const before = feed(qc)

        updatePostInAllLists(qc, "nobody", (p) => ({ ...p, likes_count: 0 }))

        expect(feed(qc)).toBe(before)
    })

    it("mapPostsInPage returns the page itself when nothing changed", () => {
        const page: FeedPage = {
            results: [makePost("a")],
            next_cursor: null,
            promoted: [promotedPost(makePost("b")), promotedTrial()],
        }
        expect(mapPostsInPage(page, (p) => p)).toBe(page)
        // A trial entry is never handed to a post function.
        const seen: string[] = []
        mapPostsInPage(page, (p) => {
            seen.push(p.id)
            return p
        })
        expect(seen).toEqual(["a", "b"])
    })
})
