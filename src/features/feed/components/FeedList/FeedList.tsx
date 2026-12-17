"use client"

import { useEffect, useMemo, useCallback, type ReactNode } from "react"
import { Icon } from "@iconify/react"
import LoadMoreError from "@/features/posts/components/LoadMoreError/LoadMoreError"
import PostCard from "@/features/posts/components/PostCard/PostCard"
import PostViewerProvider from "@/features/posts/components/PostViewer/PostViewerProvider"
import { useLoadMoreSentinel } from "@/features/posts/hooks/useLoadMoreSentinel"
import type { FetchPostsParams } from "@/features/posts/services/posts.api"
import { dedupePosts } from "@/features/posts/utils/dedupePosts"
import { preloadReactionIcons } from "@/features/posts/utils/reactions"
import { useFeedList } from "../../hooks/useFeedQueries"
import { useImpressionTracker } from "../../hooks/useImpressionTracker"
import styles from "./FeedList.module.css"
import PostSkeleton from "@/features/posts/components/PostCard/PostCardSkeleton"
import PromotedCard from "@/features/boosts/components/PromotedCard/PromotedCard"
import { feedRows } from "@/features/boosts/promoted"

// Stable empty reference so memoized PostCards never re-render from a fresh
// object literal on each FeedList render.
const EMPTY_QUERY_PARAMS: FetchPostsParams = {}

function EmptyState() {
    return (
        <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>
                <Icon icon="mdi:newspaper-variant-outline" width={48} height={48} />
            </div>
            <p className={styles.emptyTitle}>No posts yet</p>
            <p className={styles.emptyBody}>Check back later for new updates from your network.</p>
        </div>
    )
}

function LoadingMore() {
    return (
        <div className={styles.loadingMore}>
            <span className={styles.loadingSpinner} aria-hidden="true" />
            <span className={styles.loadingText}>Loading more…</span>
        </div>
    )
}

function EndOfList() {
    return (
        <div className={styles.endOfList}>
            <span className={styles.endDot} />
            <span>You&apos;re all caught up</span>
            <span className={styles.endDot} />
        </div>
    )
}

/**
 * `top` is rendered as the first item of the column, in every state (loading,
 * empty, failed, loaded): the home page puts the install banner there, and it
 * must not wait for the feed.
 */
export default function FeedList({ top }: { top?: ReactNode } = {}) {
    const {
        data,
        isLoading,
        isError,
        isFetchingNextPage,
        isFetchNextPageError,
        hasNextPage,
        fetchNextPage,
    } = useFeedList()

    // The reaction emoji are fetched on first render; ask for all four now,
    // while the feed loads, so the picker never opens on empty boxes.
    useEffect(() => preloadReactionIcons(), [])

    // Independent of the pagination observer below: different threshold,
    // different job. See useImpressionTracker. markSeen is what the
    // full-screen viewer reports through — its posts never cross the
    // observer, but they were read all the same.
    const { getPostRef, markSeen } = useImpressionTracker()

    // The sentinel and the full-screen viewer both page this query. Without
    // cancelRefetch: false the second caller cancels the request in flight
    // and starts it again — the server does every page twice.
    const loadMore = useCallback(
        () => fetchNextPage({ cancelRefetch: false }),
        [fetchNextPage]
    )

    const sentinelRef = useLoadMoreSentinel({
        hasNextPage,
        isFetchingNextPage,
        isError: isFetchNextPageError,
        fetchNextPage: loadMore,
    })

    // Flatten once per data change, not on every render (e.g. isFetchingNextPage).
    // Deduped: the variety pattern can hand a post back twice across pages,
    // and React must never see two children with one key.
    const allPosts = useMemo(
        () => dedupePosts(data?.pages.flatMap((p) => p.results) ?? []),
        [data]
    )

    // What is drawn: the same organic posts, plus each page's Promoted item at
    // its position in that page. The viewer, the impression tracker and the
    // dedupe above see organic posts only; a promoted post opens its own
    // single-post viewer (PromotedCard).
    const rows = useMemo(() => feedRows(data?.pages ?? []), [data])

    if (isLoading) {
        return (
            <div className={styles.wrapper}>
                <div className={styles.list}>
                    {top}
                    {Array.from({ length: 3 }).map((_, i) => (
                        <PostSkeleton key={i} />
                    ))}
                </div>
            </div>
        )
    }

    // The full error state only when there is nothing to show: a failed NEXT
    // page also sets isError, and unmounting the list for that would take
    // the open viewer (and its history entry) down with it.
    if (isError && !data) {
        return (
            <>
                {top && <div className={styles.list}>{top}</div>}
                <div className={styles.errorState}>
                    <Icon icon="mdi:alert-circle-outline" width={32} height={32} />
                    <p>Failed to load feed.</p>
                </div>
            </>
        )
    }

    if (allPosts.length === 0) {
        return (
            <>
                {top && <div className={styles.list}>{top}</div>}
                <EmptyState />
            </>
        )
    }

    return (
        <div className={styles.wrapper}>
            {/* The full-screen viewer swipes through THIS list and pages it
                through the same query, so the list already has every post
                the viewer loaded when it closes on one of them. */}
            <PostViewerProvider
                posts={allPosts}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                fetchNextPage={loadMore}
                isError={isFetchNextPageError}
                onPostSeen={markSeen}
                endLabel="Back to feed"
                queryParams={EMPTY_QUERY_PARAMS}
            >
                <div className={styles.list}>
                    {top}
                    {rows.map((row) =>
                        row.kind === "promoted" ? (
                            <div key={row.key} className={styles.feedItem}>
                                <PromotedCard promo={row.promo} surface="feed" />
                            </div>
                        ) : (
                            <div
                                key={row.key}
                                ref={getPostRef(row.post.id)}
                                className={styles.feedItem}
                            >
                                {/* The "Suggested" marker lives inside PostCard's header
                                    (top-right), driven by post.feed_source. */}
                                <PostCard post={row.post} queryParams={EMPTY_QUERY_PARAMS} />
                            </div>
                        )
                    )}
                </div>
            </PostViewerProvider>

            <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />
            {isFetchingNextPage && <LoadingMore />}
            {isFetchNextPageError && !isFetchingNextPage && <LoadMoreError onRetry={loadMore} />}
            {!hasNextPage && allPosts.length > 0 && <EndOfList />}
        </div>
    )
}
