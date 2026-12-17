"use client"

/**
 * PostViewer — the full-screen post: reels-style on a phone, a split panel
 * (media + comments) on desktop, moving through the LIST it was opened from.
 *
 * Replaces the media-only lightbox MediaCarousel used to own. It renders the
 * live `Post` objects it is handed and never copies them into state: every
 * like, save and comment count is the React Query cache's, so the card
 * underneath is already right when this closes — and pages fetched from in
 * here land in the same cache, so the list has them too.
 *
 * The active post is tracked by ID, never by index. The list can change
 * under the reader (a delete, a block, a refetch after a failed mutation);
 * viewerList.ts decides where to go when the active post disappears.
 *
 * What lives here: the portal + dialog, the history entry (back closes the
 * viewer, and only the top-most sheet when one is open), the scroll lock,
 * focus in/out, the keyboard, pagination, and the sheets a post can open
 * (comments, options, edit, likes). Everything visual is in the two layouts.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import PostComments from "@/features/posts/components/PostComments/PostComments"
import PostOptionsSheet from "@/features/posts/components/PostOptionsSheet/PostOptionsSheet"
import PostLikesModal from "@/features/posts/components/PostLikesModal/PostLikesModal"
import EditPostModal from "@/features/posts/components/EditPostModal/EditPostModal"
import { usePostPermissions } from "@/features/posts/hooks/usePostPermissions"
import { useToggleLike } from "@/features/posts/hooks/usePostMutations"
import { useZoomPan } from "@/features/posts/hooks/useZoomPan"
import type { FetchPostsParams, Post, PostMedia } from "@/features/posts/services/posts.api"
import { usePublicProfile } from "@/features/profile/context/PublicProfileContext"
import { isNavigatingAway, useBackToClose } from "@/shared/hooks/useBackToClose"
import { returnFocus } from "@/shared/services/focusReturn"
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock"
import { useHtmlFlag } from "@/shared/hooks/useHtmlFlag"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { useSuspendPlayback } from "@/shared/media/playback"
import {
  FadeTransition,
  OverlayPresence,
  useOverlayExiting,
} from "@/shared/components/ui/Overlay"
import { posterSrc } from "@/shared/services/mediaDelivery"
import { usePostViewerStore } from "@/store/postViewer.store"
import DesktopSplitLayout from "./DesktopSplitLayout"
import PhoneReelsLayout from "./PhoneReelsLayout"
import type { ZoomPan } from "./ViewerMedia"
import type { ViewerVideoApi } from "./ViewerVideo"
import {
  autoFetchExhausted,
  emptyPageStreak,
  viewablePosts,
  nextActiveId,
  shouldFetchMore,
  tailSlide,
  type TailSlide,
} from "./viewerList"
import styles from "./PostViewer.module.css"

/** Same breakpoint as AppShell: the top bar turns into the desktop nav here. */
const DESKTOP_QUERY = "(min-width: 768px)"

/** A post counts as read once it has been the active one this long. */
const SEEN_MS = 1000

/**
 * Longest the fetch guard may hold a request open without hearing from the
 * query — well past any real page fetch, so it only ever catches a request
 * that went nowhere.
 */
const REQUEST_GUARD_MS = 10_000

/**
 * How long the viewer waits before writing the reader's position onto its
 * history entry. Long enough that flicking through five posts writes once
 * or twice rather than five times (Safari rate-limits replaceState), short
 * enough that a reader who stops to read has it recorded long before they
 * tap anything. A navigation flushes it anyway.
 */
const RESTORE_WRITE_MS = 250

const EMPTY_QUERY_PARAMS: FetchPostsParams = {}

export interface PostViewerPagination {
  hasNextPage: boolean
  isFetchingNextPage: boolean
  /** May return the query's promise; the fetch guard clears when it settles. */
  fetchNextPage: () => unknown
  isError?: boolean
}

/** Why the viewer closed — a link tap changes the page, so nothing lands. */
export type PostViewerCloseReason = "close" | "navigate"

export interface PostViewerProps {
  /** The list the viewer moves through. Live cache objects, never copies. */
  posts: Post[]
  initialPostId: string
  initialSlide?: number
  /** Where the reader got to, so the caller can land the list there. */
  onClose: (lastPostId: string, lastSlide: number, reason: PostViewerCloseReason) => void
  /** Fetched when the reader nears the end of the loaded viewable posts. */
  pagination?: PostViewerPagination
  /** Fires once a post has been active for a second. */
  onPostSeen?: (postId: string) => void
  /** The end slide's button — "Back to feed", "Back to explore". */
  endLabel?: string
  /** Forwarded to the like mutation, as PostCard does for PostActions. */
  queryParams?: FetchPostsParams
  /** Profile preview list — deletes refetch rather than filter (PostOptionsSheet). */
  isPreview?: boolean
  /**
   * This mount is the reader COMING BACK to a viewer they left by tapping a
   * link — the overlay's history entry is still there and the browser is
   * sitting on it, so adopt it instead of pushing a second one.
   */
  restored?: boolean
}

/** Everything a layout needs; both layouts take exactly this. */
export interface ViewerLayoutProps {
  /** The viewable posts of the list (media or text), in order. */
  items: Post[]
  post: Post
  index: number
  /** The active post's media, in display order. Empty for a text post. */
  media: PostMedia[]
  slide: number
  goToSlide: (next: number) => void
  zoom: ZoomPan
  videoApiRef: RefObject<ViewerVideoApi | null>
  queryParams: FetchPostsParams
  isPostOwner: boolean
  /**
   * The last double-tap, or null. Layouts hand the bolt only to the post
   * AND slide it landed on (burstKeyFor) — a fresh key on every slide that
   * mounted would replay it on posts nobody liked.
   */
  burst: LikeBurstTarget | null
  onDoubleTapLike: () => void
  openComments: () => void
  openOptions: () => void
  openLikes: () => void
  requestClose: () => void
  /**
   * Follow a link out of the viewer. Named for what it does to the VIEWER:
   * it leaves, the viewer stays open in history, and a back press brings it
   * back. (It is not useBackToClose's navigateAway, which would close it.)
   */
  leaveToHref: (href: string) => void
  /** Make `id` the active post (the phone's observer, desktop's nav). */
  activatePost: (id: string) => void
  goToPost: (delta: 1 | -1) => void
  hasPrevPost: boolean
  hasNextPost: boolean
  tail: TailSlide
  endLabel: string
  onRetry: () => void
  onLoadMore: () => void
}

type Sheet = "comments" | "options" | "edit" | "likes" | null

/** Shortcuts stay out of anything the user types into. */
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.closest !== "function") return false
  return Boolean(
    el.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")
  )
}

/**
 * True when no other modal sits above `el`. Every sheet and modal in the app
 * is an `aria-modal` portal appended to <body> when it opens, so the last one
 * in document order is the one on top — including the login wall, which is
 * rendered by a provider outside this tree.
 */
function isTopmostDialog(el: HTMLElement | null): boolean {
  if (!el) return false
  const dialogs = document.querySelectorAll('[aria-modal="true"]')
  return dialogs[dialogs.length - 1] === el
}

/**
 * What the focus trap cycles through. No `video`: none in the viewer draws native
 * controls, so focusing one does nothing and the trap sticks on it. Nothing
 * hidden either: a warm stage slot (aria-hidden), an off-screen reels page (inert).
 */
function tabStopsIn(root: HTMLElement): HTMLElement[] {
  const candidates = root.querySelectorAll<HTMLElement>(
    'button:not([disabled]), [href], input, textarea, select, [tabindex]:not([tabindex="-1"])'
  )
  return Array.from(candidates).filter((el) => !el.closest('[aria-hidden="true"], [inert]'))
}

function isModifiedClick(e: React.MouseEvent): boolean {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

/** Where the last double-tap landed; `key` changes per tap so the bolt replays. */
export interface LikeBurstTarget {
  key: number
  postId: string
  slide: number
}

/** The burst key a slide should mount with: the tap's key on the tapped slide, 0 elsewhere. */
export function burstKeyFor(
  burst: LikeBurstTarget | null,
  postId: string,
  slide: number
): number {
  return burst && burst.postId === postId && burst.slide === slide ? burst.key : 0
}

export default function PostViewer({
  posts,
  initialPostId,
  initialSlide = 0,
  onClose,
  pagination,
  onPostSeen,
  endLabel = "Back to feed",
  queryParams = EMPTY_QUERY_PARAMS,
  isPreview = false,
  restored = false,
}: PostViewerProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY)

  // ── The list, and where we are in it ────────────────────────
  const items = useMemo(() => viewablePosts(posts), [posts])
  const ids = useMemo(() => items.map((p) => p.id), [items])

  const [activePostId, setActivePostId] = useState(initialPostId)
  const [slide, setSlide] = useState(initialSlide)

  // RE-OPENED WHILE ITS CLOSE WAS STILL FADING OUT. The callers mount this in
  // an OverlayPresence, and a tile tapped during the fade brings back THIS
  // element (motion restores it rather than mounting a new one) with the new
  // post in its props. Start on that post, as a fresh mount would.
  const exiting = useOverlayExiting()
  const [wasExiting, setWasExiting] = useState(exiting)
  if (wasExiting !== exiting) {
    setWasExiting(exiting)
    if (!exiting) {
      setActivePostId(initialPostId)
      setSlide(initialSlide)
    }
  }

  // The ordering as of the last render. When it changes and the active post
  // is no longer in it, re-target during render (React's "adjust state on a
  // prop change" pattern) so no frame ever shows a post that is gone.
  const [knownIds, setKnownIds] = useState(ids)
  if (knownIds !== ids && !sameIds(knownIds, ids)) {
    setKnownIds(ids)
    if (!ids.includes(activePostId)) {
      const next = nextActiveId(knownIds, ids, activePostId)
      if (next) {
        setActivePostId(next)
        setSlide(0)
      }
    }
  }

  const index = ids.indexOf(activePostId)
  const post: Post | undefined = index >= 0 ? items[index] : undefined

  const activatePost = useCallback((id: string) => {
    setActivePostId(id)
    setSlide(0)
  }, [])

  // ── History / scroll lock / focus ───────────────────────────
  // Where the reader is, readable from the one-shot close callback.
  const positionRef = useRef({ postId: activePostId, slide })
  useEffect(() => { positionRef.current = { postId: activePostId, slide } })
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })
  // A link tap is in flight. Re-entrancy guard first — a second tap while
  // the router is working must not navigate twice — and the answer to "did
  // this close because the reader shut it, or because they left?" second.
  // Nothing SHOULD close while leaving (the viewer suspends rather than
  // closing), which is why "navigate" is now only a safety net.
  const leavingRef = useRef(false)
  // Closed once. Every path ends at the same popstate-driven close, and a
  // second report of it would land the provider twice; the guard is cheaper
  // than reasoning about which path got there first.
  const closedRef = useRef(false)
  /**
   * SUSPENDED — hidden here, still open in history.
   *
   * A link tap hides the viewer in the same frame it is tapped, because
   * waiting for the router before anything happens reads as a dead tap.
   * What it must NOT do is close: the entry stays, the profile is pushed on
   * top of it, and a back press comes back to this viewer on this post. The
   * component is unmounted a moment later by the route change itself, with
   * its entry deliberately left outstanding (useBackToClose's suspended
   * list is what stops the orphan check popping it).
   */
  const [leaving, setLeaving] = useState(false)

  const handleClose = useCallback(() => {
    if (closedRef.current) return
    closedRef.current = true
    onCloseRef.current(
      positionRef.current.postId,
      positionRef.current.slide,
      // A toast's View takes every overlay down on its way to another page:
      // the same as a link tap here, nothing to land on.
      leavingRef.current || isNavigatingAway() ? "navigate" : "close"
    )
  }, [])

  // Reserve ONE history entry so the back button/gesture closes the viewer
  // instead of navigating away; a sheet opened on top reserves its own, so
  // back there closes only the sheet. URL never changes.
  //
  // On a restore the entry already exists — the reader is standing on it —
  // so it is adopted rather than pushed again.
  const { requestClose, navigateKeeping, setRestoreState } = useBackToClose(
    handleClose,
    { adoptCurrentEntry: restored }
  )
  useBodyScrollLock()
  // Covers the mobile bars: the toasts stop offsetting themselves by them.
  useHtmlFlag("chrome-covered")

  // The feed underneath stops, and picks up when this closes. Also the moment a
  // link tap hides this frame: the viewer is suspended, not closed, but the
  // page under it is what the reader sees until the route has changed.
  useSuspendPlayback(!leaving)

  // Tell the lists a viewer is up: it pages the query itself meanwhile.
  const setViewerOpen = usePostViewerStore((s) => s.setOpen)
  useEffect(() => {
    setViewerOpen(true)
    return () => setViewerOpen(false)
  }, [setViewerOpen])

  /**
   * WHERE THE READER IS, ON THE HISTORY ENTRY.
   *
   * The entry is what a back press from a profile lands on, and the payload
   * is all the provider has to reopen from — so it has to say post #7, not
   * the post the viewer happened to open on. Coalesced because a swipe can
   * change the active post several times in a second and replaceState is
   * rate-limited in Safari; flushed before any navigation, which is the one
   * moment it has to be exact.
   */
  const writeRestoreRef = useRef(0)
  const flushRestore = useCallback(() => {
    if (writeRestoreRef.current) {
      window.clearTimeout(writeRestoreRef.current)
      writeRestoreRef.current = 0
    }
    setRestoreState({
      postId: positionRef.current.postId,
      slide: positionRef.current.slide,
    })
  }, [setRestoreState])

  useEffect(() => {
    // positionRef is updated by the effect declared above this one, so it is
    // already this render's position by the time the timer is armed.
    if (writeRestoreRef.current) window.clearTimeout(writeRestoreRef.current)
    writeRestoreRef.current = window.setTimeout(() => {
      writeRestoreRef.current = 0
      setRestoreState({
        postId: positionRef.current.postId,
        slide: positionRef.current.slide,
      })
    }, RESTORE_WRITE_MS)
    return () => {
      if (writeRestoreRef.current) {
        window.clearTimeout(writeRestoreRef.current)
        writeRestoreRef.current = 0
      }
    }
  }, [activePostId, slide, setRestoreState])

  /**
   * A LINK INSIDE THE VIEWER — the viewer is SUSPENDED, not closed.
   *
   * The entry stays where it is and the profile is pushed on top of it, so
   * history reads [list] → [viewer] → [profile] and one back press comes
   * back HERE. Nothing is closed: no handleClose, no reason, no landing —
   * there is nothing to land on yet, because the reader has not finished
   * with the viewer.
   *
   * In order: hide this frame (the tap must be answered at once, and lifts the
   * suspension above), make sure the entry knows which post the reader is on,
   * and only then navigate.
   */
  const leave = useCallback(
    (href: string) => {
      if (leavingRef.current) return
      leavingRef.current = true
      setLeaving(true)
      setViewerOpen(false)
      flushRestore()
      navigateKeeping(href)
    },
    [flushRestore, navigateKeeping, setViewerOpen]
  )

  /**
   * An ORDINARY close — the ✕, Escape, the backdrop, the end slide.
   *
   * The payload goes first: the entry survives a back press as a forward
   * entry, and one left carrying a position would reopen the viewer on a
   * forward press after the reader had deliberately shut it.
   */
  const closeViewer = useCallback(() => {
    setRestoreState(null)
    requestClose()
  }, [requestClose, setRestoreState])

  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    // Move focus in so Esc and the arrow keys work without a click first.
    dialogRef.current?.focus()
    return () => {
      // Back to the tile that opened this — a keyboard user should land
      // exactly where they were, ring included; a reader who tapped ✕ or
      // swiped back gets the focus without the ring (iOS Safari would
      // otherwise draw the tile's :focus-visible outline until the next
      // tap). preventScroll: the list is about to be landed on the post the
      // reader got to, and a focus that scrolled would drag it back to the
      // one they opened.
      returnFocus(previouslyFocused)
    }
  }, [])

  // Back from a close that was still fading out (see `exiting` above): it is
  // open again, so it can close again, and the keyboard works without a click.
  useEffect(() => {
    if (exiting) return
    closedRef.current = false
    dialogRef.current?.focus()
  }, [exiting])

  // Nothing left to show (every post deleted or blocked) — leave. In
  // single-post mode the card unmounts this first.
  useEffect(() => {
    if (!post) closeViewer()
  }, [post, closeViewer])

  // Read = active for a full second. Swiping straight past is not reading.
  const onPostSeenRef = useRef(onPostSeen)
  useEffect(() => { onPostSeenRef.current = onPostSeen })
  const postId = post?.id
  useEffect(() => {
    if (!postId) return
    const timer = window.setTimeout(() => onPostSeenRef.current?.(postId), SEEN_MS)
    return () => window.clearTimeout(timer)
  }, [postId])

  // ── Pagination ──────────────────────────────────────────────
  const hasNextPage = pagination?.hasNextPage ?? false
  const isFetchingNextPage = pagination?.isFetchingNextPage ?? false
  const isError = pagination?.isError ?? false
  const fetchNextPage = pagination?.fetchNextPage

  // Pages that added no viewable post, in a row. Derived from the fetch flag
  // flipping (during render again), so the tail can switch to "Load more"
  // without an effect setting state.
  const [wasFetching, setWasFetching] = useState(isFetchingNextPage)
  const [countBeforeFetch, setCountBeforeFetch] = useState(items.length)
  const [emptyStreak, setEmptyStreak] = useState(0)
  if (wasFetching !== isFetchingNextPage) {
    setWasFetching(isFetchingNextPage)
    if (isFetchingNextPage) {
      setCountBeforeFetch(items.length)
    } else {
      setEmptyStreak((s) => emptyPageStreak(s, items.length - countBeforeFetch))
    }
  }
  const exhausted = autoFetchExhausted(emptyStreak)

  // One request per approach to the end: set when we ask, cleared once the
  // fetch is under way. Covers StrictMode's double effect and a run of fast
  // swipes before the flag has flipped. It must never stay set: a fetch that
  // starts AND settles between two renders never shows this component a
  // `true` flag, and one that never starts (the query was paused, the list
  // dropped the callback) flips nothing at all — either way the tail would
  // say "Loading more…" forever. So it clears on every flip of the flag, on
  // the fetch's own settling, and on a timer regardless.
  const requestedRef = useRef(false)
  const requestTimerRef = useRef<number | null>(null)
  const clearRequested = useCallback(() => {
    requestedRef.current = false
    if (requestTimerRef.current !== null) {
      window.clearTimeout(requestTimerRef.current)
      requestTimerRef.current = null
    }
  }, [])
  // Cleanup runs on each flip of the flag (a fetch starting or settling) and
  // on unmount, which also stops the timer.
  useEffect(() => clearRequested, [isFetchingNextPage, clearRequested])

  /** fetchNextPage with the guard: set while a request of ours is on its way. */
  const requestNextPage = useCallback(() => {
    if (!fetchNextPage) return
    requestedRef.current = true
    if (requestTimerRef.current !== null) window.clearTimeout(requestTimerRef.current)
    requestTimerRef.current = window.setTimeout(clearRequested, REQUEST_GUARD_MS)
    // The list's fetchNextPage hands back the query's promise: the guard
    // clears the moment it settles, success or error, even when no render
    // ever saw the flag up.
    const result = fetchNextPage() as { then?: unknown } | null | undefined
    if (typeof result?.then === "function") {
      ;(result as Promise<unknown>).then(clearRequested, clearRequested)
    }
  }, [fetchNextPage, clearRequested])

  useEffect(() => {
    // An error waits for "Try again"; five empty pages wait for "Load more".
    if (!fetchNextPage || isError || exhausted) return
    if (!shouldFetchMore({ index, count: items.length, hasNextPage, isFetchingNextPage })) return
    if (requestedRef.current) return
    requestNextPage()
  }, [fetchNextPage, requestNextPage, isError, exhausted, index, items.length, hasNextPage, isFetchingNextPage])

  const onRetry = useCallback(() => {
    requestNextPage()
  }, [requestNextPage])

  const onLoadMore = useCallback(() => {
    setEmptyStreak(0)
    requestNextPage()
  }, [requestNextPage])

  const tail = tailSlide({
    hasPagination: Boolean(pagination),
    hasNextPage,
    isFetchingNextPage,
    isError,
    exhausted,
  })

  // Warm the next post's first frame so a swipe lands on a picture.
  useEffect(() => {
    const next = items[index + 1]?.media
    if (!next || next.length === 0) return
    const first = [...next].sort((a, b) => a.order - b.order)[0]
    const src = first.media_type === "video" ? posterSrc(first) : first.file_url
    if (!src) return
    const img = new Image()
    img.src = src
  }, [items, index])

  // ── Links: leave through the overlay stack ───────────────────
  // Author, hashtag, mention and comment-author links all render as <Link>.
  // Captured here (portals still bubble through the React tree, so the
  // comments sheet's links arrive too) and routed through `leave`, which
  // suspends the viewer rather than closing it — back from the profile
  // comes back to this post, and the press after that closes to the list.
  const onClickCapture = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement | null
    const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null
    if (!anchor || e.defaultPrevented || isModifiedClick(e)) return
    if (anchor.target === "_blank" || anchor.hasAttribute("download")) return
    const url = new URL(anchor.href, window.location.href)
    if (url.origin !== window.location.origin) return
    e.preventDefault()
    leave(url.pathname + url.search + url.hash)
  }

  // Only ever mounted from a tap, so the document exists by then; the guard
  // is for the server pass, where it does not.
  if (typeof document === "undefined" || !post) return null

  // A plain fade, in and out: the callers mount this in an OverlayPresence.
  // The provider lands the list once the fade has finished and this has
  // unmounted (OverlayPresence onExitComplete), after the scroll lock is gone.
  return createPortal(
    <FadeTransition
      rise={false}
      ref={dialogRef}
      className={`${styles.root} ${isDesktop ? styles.rootDesktop : styles.rootPhone} ${leaving ? styles.rootLeaving : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Post by ${post.author.name}`}
      tabIndex={-1}
      // On the way out it is hidden rather than gone: `inert` and
      // aria-hidden take it out of the accessibility tree and off the tab
      // order for the frames it is still mounted (see `leaving`).
      inert={leaving || undefined}
      aria-hidden={leaving || undefined}
      onClickCapture={onClickCapture}
    >
      <PostViewerBody
        post={post}
        items={items}
        index={index}
        slide={slide}
        setSlide={setSlide}
        activatePost={activatePost}
        isDesktop={isDesktop}
        dialogRef={dialogRef}
        queryParams={queryParams}
        isPreview={isPreview}
        requestClose={closeViewer}
        leaveToHref={leave}
        tail={tail}
        endLabel={endLabel}
        onRetry={onRetry}
        onLoadMore={onLoadMore}
      />
    </FadeTransition>,
    document.body
  )
}

// ── Body: everything that needs a post ────────────────────────

interface PostViewerBodyProps {
  post: Post
  items: Post[]
  index: number
  slide: number
  setSlide: (next: number) => void
  activatePost: (id: string) => void
  isDesktop: boolean
  dialogRef: RefObject<HTMLDivElement | null>
  queryParams: FetchPostsParams
  isPreview: boolean
  requestClose: () => void
  leaveToHref: (href: string) => void
  tail: TailSlide
  endLabel: string
  onRetry: () => void
  onLoadMore: () => void
}

function PostViewerBody({
  post,
  items,
  index,
  slide,
  setSlide,
  activatePost,
  isDesktop,
  dialogRef,
  queryParams,
  isPreview,
  requestClose,
  leaveToHref,
  tail,
  endLabel,
  onRetry,
  onLoadMore,
}: PostViewerBodyProps) {
  const [sheet, setSheet] = useState<Sheet>(null)
  // Fading out: the keys are no longer the reader's to use on this viewer.
  const exiting = useOverlayExiting()
  const [burst, setBurst] = useState<LikeBurstTarget | null>(null)

  const media = useMemo(
    () => [...post.media].sort((a, b) => a.order - b.order),
    [post.media]
  )
  const safeSlide = Math.max(0, Math.min(slide, media.length - 1))
  const current = media[safeSlide] as PostMedia | undefined
  const isImage = current?.media_type === "image"

  // Non-null only while a video slide is mounted — which is exactly the
  // condition the keyboard handler needs to decide what an arrow key means.
  const videoApiRef = useRef<ViewerVideoApi | null>(null)

  // One zoom for the active slide. Double-tap is the like, so zoom keeps
  // pinch / Ctrl+wheel / drag only; on a phone it lets go with the fingers.
  const zoom = useZoomPan({
    enabled: isImage,
    wheelMode: "ctrl-zoom",
    doubleTapZoom: false,
    snapBack: !isDesktop,
  })
  const { resetZoom } = zoom

  // A different post is up: zoom back to 1×, any sheet closed. The slide was
  // reset by whoever changed the post; the caption and the comment thread
  // are keyed by post id in the layouts.
  const [shownPostId, setShownPostId] = useState(post.id)
  if (shownPostId !== post.id) {
    setShownPostId(post.id)
    setSheet(null)
    resetZoom()
  }

  const { isOwn, promotableVideos, author } = usePostPermissions(post)
  const publicView = usePublicProfile()
  const like = useToggleLike(queryParams)

  /** Change slide. Resets zoom, always — one setter so nothing can forget. */
  const goToSlide = useCallback(
    (next: number) => {
      setSlide(Math.max(0, Math.min(next, media.length - 1)))
      resetZoom()
    },
    [media.length, resetZoom, setSlide]
  )

  const hasPrevPost = index > 0
  const hasNextPost = index < items.length - 1

  const goToPost = useCallback(
    (delta: 1 | -1) => {
      const next = items[index + delta]
      if (next) activatePost(next.id)
    },
    [items, index, activatePost]
  )

  // Double-tap / double-click on the media or the text card. The like API is
  // a toggle, so it is only called when the post is NOT already reacted;
  // otherwise just the burst, which is what every double-tap in every app
  // does. The burst is pinned to this post and slide — see LikeBurstTarget.
  const onDoubleTapLike = useCallback(() => {
    if (publicView) {
      publicView.openLoginWall("react to posts from")
      return
    }
    setBurst((b) => ({ key: (b?.key ?? 0) + 1, postId: post.id, slide: safeSlide }))
    if (post.reaction?.is_reacted || like.isPending) return
    like.mutate({ post_id: post.id, type: "like" })
  }, [publicView, post.id, post.reaction?.is_reacted, like, safeSlide])

  const openComments = useCallback(() => setSheet("comments"), [])
  const openOptions = useCallback(() => setSheet("options"), [])
  const openLikes = useCallback(() => setSheet("likes"), [])
  const closeSheet = useCallback(() => setSheet(null), [])

  // ── Keyboard ────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (exiting) return
      // Typing a comment must never pause or mute the video.
      if (isTypingTarget(e.target)) return
      // A sheet on top owns the keyboard (its own Esc closes it).
      if (!isTopmostDialog(dialogRef.current)) return

      if (e.key === "Escape") {
        e.preventDefault()
        if (zoom.isZoomed) resetZoom()
        else requestClose()
        return
      }

      if (e.key === "Tab") {
        // Focus trap — keep Tab inside the overlay.
        const root = dialogRef.current
        if (!root) return
        const focusable = tabStopsIn(root)
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        // The dialog itself holds focus from the moment it opens, and the
        // browser would take Shift+Tab from there out to the page behind.
        if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
        return
      }

      // Video slide → the arrows mean "seek", not "next photo". Images keep
      // navigating exactly as before.
      const video = videoApiRef.current
      if (video) {
        if (e.key === " " || e.key === "k" || e.key === "K") {
          e.preventDefault()   // also stops the page scrolling on Space
          video.togglePlay()
          return
        }
        if (e.key === "m" || e.key === "M") { video.toggleMute(); return }
        if (e.key === "ArrowRight") { e.preventDefault(); video.seekBy(5); return }
        if (e.key === "ArrowLeft") { e.preventDefault(); video.seekBy(-5); return }
      }

      if (e.key === "ArrowRight" && !zoom.isZoomed) goToSlide(safeSlide + 1)
      if (e.key === "ArrowLeft" && !zoom.isZoomed) goToSlide(safeSlide - 1)
      if (e.key === "ArrowDown") { e.preventDefault(); goToPost(1) }
      if (e.key === "ArrowUp") { e.preventDefault(); goToPost(-1) }
      if (e.key === "+" || e.key === "=") zoom.zoomBy(1)
      if (e.key === "-") zoom.zoomBy(-1)
    }
    document.addEventListener("keydown", handler)
    return () => document.removeEventListener("keydown", handler)
  }, [dialogRef, zoom, resetZoom, requestClose, goToSlide, goToPost, safeSlide, exiting])

  const layoutProps: ViewerLayoutProps = {
    items,
    post,
    index,
    media,
    slide: safeSlide,
    goToSlide,
    zoom,
    videoApiRef,
    queryParams,
    isPostOwner: isOwn,
    burst,
    onDoubleTapLike,
    openComments,
    openOptions,
    openLikes,
    requestClose,
    leaveToHref,
    activatePost,
    goToPost,
    hasPrevPost,
    hasNextPost,
    tail,
    endLabel,
    onRetry,
    onLoadMore,
  }

  return (
    <>
      {isDesktop ? (
        <DesktopSplitLayout {...layoutProps} />
      ) : (
        <PhoneReelsLayout {...layoutProps} />
      )}

      {/* ── Sheets above the viewer (each is its own portal + z-index) ──
          One presence each, so options → edit can slide one out while the
          other comes in. */}
      <OverlayPresence>
        {sheet === "comments" && (
          <PostComments
            postId={post.id}
            commentsCount={post.comments_count}
            isPostOwner={isOwn}
            onClose={closeSheet}
          />
        )}
      </OverlayPresence>

      <OverlayPresence>
        {sheet === "options" && (
          <PostOptionsSheet
            postId={post.id}
            isOwn={isOwn}
            isPreview={isPreview}
            isSaved={post.is_saved ?? false}
            promotableVideos={promotableVideos}
            onClose={closeSheet}
            onEdit={() => setSheet("edit")}
            author={author}
          />
        )}
      </OverlayPresence>

      <OverlayPresence>
        {sheet === "edit" && (
          <EditPostModal post={post} onClose={closeSheet} />
        )}
      </OverlayPresence>

      <OverlayPresence>
        {sheet === "likes" && (
          <PostLikesModal
            postId={post.id}
            totalCount={post.likes_count}
            onClose={closeSheet}
          />
        )}
      </OverlayPresence>
    </>
  )
}
