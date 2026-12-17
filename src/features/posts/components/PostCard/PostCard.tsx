"use client"

import { Fragment, memo, useCallback, useState } from "react"
import Link from "next/link"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import { Icon } from "@iconify/react"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import MediaCarousel from "@/features/posts/components/MediaCarousel/MediaCarousel"
import PostActions from "@/features/posts/components/PostActions/PostActions"
import PostComments from "@/features/posts/components/PostComments/PostComments"
import PostOptionsSheet, {
  type PostBoostOption,
} from "@/features/posts/components/PostOptionsSheet/PostOptionsSheet"
import PromotedLabel from "@/features/boosts/components/PromotedLabel/PromotedLabel"
import { PERSON_ACCOUNT, orgAccount } from "@/features/plans/billing"
import { ORG_PERMISSIONS, useOrgPermission } from "@/shared/permissions/orgPermissions"
import PostLikesModal from "@/features/posts/components/PostLikesModal/PostLikesModal"
import EditPostModal from "@/features/posts/components/EditPostModal/EditPostModal"
import PostViewer from "@/features/posts/components/PostViewer/PostViewer"
import { usePostViewer } from "@/features/posts/components/PostViewer/PostViewerProvider"
import { usePostPermissions } from "@/features/posts/hooks/usePostPermissions"
import { fmtCount } from "@/features/posts/utils/format"
import { DEFAULT_REACTION, getTopReactions } from "@/features/posts/utils/reactions"
import { usePublicProfile } from "@/features/profile/context/PublicProfileContext"
import type { Post, PostMention } from "@/features/posts/services/posts.api"
import type { FetchPostsParams } from "@/features/posts/services/posts.api"
import styles from "./PostCard.module.css"
import { OverlayPresence } from "@/shared/components/ui/Overlay"
import { useNavigation } from "@/shared/services/navigation.service"

dayjs.extend(relativeTime)

// ── Content with "see more" ───────────────────────────────────

const CONTENT_LIMIT = 220

// POST_CONTENT_LINKIFY — one pass tokenizes both entity kinds
//
// Mirrors posts/services/post_content_service.py (HASHTAG_RE and MENTION_RE),
// so what renders as a link is exactly what the backend parsed out of the same
// body — change one and change the other. Each alternative wraps its WHOLE
// match in a capture group so String.split hands the tokens back interleaved
// with the plain text between them.
//
// The mention branch is letters/digits/underscore for BOTH actor types: users
// and organizations draw from one namespace now, and the dot organizations
// used to allow is gone. "@kochifc." at the end of a sentence still tokenizes
// as "@kochifc" — because the charset stops at the full stop, not because the
// pattern works around it.
// Exported so the charset can be asserted against the backend's in a test
// rather than only in review — this pair has drifted before.
export const CONTENT_SPLIT_RE = /(#[A-Za-z0-9_]{1,50}|@[A-Za-z0-9_]+)/

type ContentSegment =
  | { kind: "text"; key: string; value: string }
  | { kind: "hashtag"; key: string; value: string }
  | { kind: "mention"; key: string; value: string; mention: PostMention }

function splitContent(
  text: string,
  mentions: PostMention[]
): ContentSegment[] {
  // Resolution is the backend's call, not a guess from the text: only handles
  // it actually matched to an account become links. Folded to lowercase
  // because the body can spell the handle in any case.
  const byHandle = new Map(
    mentions.map((mention) => [mention.username.toLowerCase(), mention])
  )

  const segments: ContentSegment[] = []

  text.split(CONTENT_SPLIT_RE).forEach((part, index) => {
    if (!part) return // split() emits "" between adjacent tokens

    // One alternation with one capture ⇒ parts alternate text, token, text, ...
    // The index is a stable key: it only moves when the text itself changes.
    if (index % 2 === 0) {
      segments.push({ kind: "text", key: `t${index}`, value: part })
      return
    }

    if (part.startsWith("#")) {
      segments.push({ kind: "hashtag", key: `h${index}`, value: part })
      return
    }

    const mention = byHandle.get(part.slice(1).toLowerCase())
    segments.push(
      mention
        ? { kind: "mention", key: `m${index}`, value: part, mention }
        : // Unresolved "@nobody" is ordinary prose, not a dead link.
          { kind: "text", key: `t${index}`, value: part }
    )
  })

  return segments
}

export function PostContent({
  text,
  mentions = [],
  limit = CONTENT_LIMIT,
  className,
}: {
  text: string
  mentions?: PostMention[]
  /**
   * Characters shown before "see more". `Infinity` disables the fold — the
   * full-screen viewer clamps by LINES with its own control instead, and two
   * "more" buttons on one caption would be one too many.
   */
  limit?: number
  className?: string
}) {
  const [expanded, setExpanded] = useState(false)
  // Routed, not hardcoded: from the org-admin feed these have to stay inside
  // the admin route space or tapping one silently flips back to the personal
  // account. In the user app they resolve to the plain paths either way.
  const { toSearch, toProfile } = useNavigation()

  const isLong = text.length > limit
  const trimmed = isLong ? text.slice(0, limit).replace(/\s+\S*$/, "") : text
  const display = isLong && !expanded ? trimmed + "…" : text

  // The card itself has no click handler today, but these links sit inside
  // PostCard's header/body region — stopping propagation keeps them working if
  // one is ever added above them.
  const stopBubble = (event: React.MouseEvent) => event.stopPropagation()

  return (
    <div className={className ?? styles.content}>
      {/* Segments are inline children of the SAME <p>, so the module's
          white-space: pre-wrap still owns line breaks and spacing. */}
      <p className={styles.contentText}>
        {splitContent(display, mentions).map((segment) => {
          if (segment.kind === "hashtag") {
            return (
              <Link
                key={segment.key}
                href={toSearch(segment.value)}
                className={styles.hashtag}
                onClick={stopBubble}
              >
                {segment.value}
              </Link>
            )
          }

          if (segment.kind === "mention") {
            return (
              <Link
                key={segment.key}
                href={toProfile(
                  segment.mention.username,
                  segment.mention.type === "organization" ? "organization" : "user"
                )}
                className={styles.mention}
                onClick={stopBubble}
              >
                {segment.value}
              </Link>
            )
          }

          return <Fragment key={segment.key}>{segment.value}</Fragment>
        })}
      </p>
      {isLong && (
        <button
          className={styles.seeMoreBtn}
          onClick={() => setExpanded((v) => !v)}
          type="button"
        >
          {expanded ? "see less" : "see more"}
        </button>
      )}
    </div>
  )
}


// ── Post card ─────────────────────────────────────────────────

interface PostCardProps {
  post: Post
  queryParams: FetchPostsParams,
  isPreview?: boolean
  /** A Promoted slot's post: "Promoted" in the header, never "Suggested". */
  promoted?: boolean
}

/** What the Boost sheet shows for a post: its first words, the author, a picture. */
function postBoostPreview(post: Post) {
  const words = (post.content ?? "").trim().replace(/\s+/g, " ")
  const first = post.media[0]
  const image =
    (first && (first.thumbnail_url || (first.media_type === "image" ? first.file_url : ""))) ||
    post.author.profile_photo ||
    post.author.logo ||
    ""
  return {
    name: words ? (words.length > 80 ? `${words.slice(0, 79)}…` : words) : "Your post",
    subtitle: post.author.name ?? "",
    image,
  }
}

function PostCard({ post, queryParams, isPreview = false, promoted = false }: PostCardProps) {
  const [showComments, setShowComments] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [showLikes, setShowLikes] = useState(false)
  // Slide the full-screen viewer opened on; null while closed. Only used
  // outside a PostViewerProvider — inside one, the list's viewer opens.
  const [viewerSlide, setViewerSlide] = useState<number | null>(null)
  const listViewer = usePostViewer()
  const openViewer = useCallback(
    (slide: number) => {
      if (listViewer) listViewer.open(post.id, slide)
      else setViewerSlide(slide)
    },
    [listViewer, post.id]
  )

  // Non-null only on a public profile viewed logged out.
  const publicView = usePublicProfile()

  // Own / promotable / author — the same rules the full-screen viewer applies.
  const { isOwn, promotableVideos, author } = usePostPermissions(post)

  // Boost post: your own public post, or your club's with billing.manage
  // (isOwn already means the club is the one acting). The ⋯ row asks the
  // server only when the sheet opens.
  const canManageClubBilling = useOrgPermission(ORG_PERMISSIONS.BILLING_MANAGE)
  const boostOption: PostBoostOption | undefined =
    isOwn &&
    !isPreview &&
    post.visibility === "public" &&
    (post.author_type !== "organization" || canManageClubBilling)
      ? {
          account:
            post.author_type === "organization" ? orgAccount(post.author.id) : PERSON_ACCOUNT,
          preview: postBoostPreview(post),
        }
      : undefined
  const { toProfile } = useNavigation()

  const timeAgo = dayjs(post.created_at).fromNow()
  const topReactions = getTopReactions(post.likes_breakdown)

  function getAuthorProfileHref(post: Post): string {
    return toProfile(
      post.author.username,
      post.author_type as "user" | "organization"
    )
  }

  return (
    // data-post-id is how landOnPost() finds the card when the full-screen
    // viewer closes on a different post than it opened on.
    <article className={styles.card} data-post-id={post.id}>

      {/* ── Header ── */}
      <div className={styles.cardHeader}>
        <Link href={getAuthorProfileHref(post)} className={styles.authorLink}>
          <Avatar
            src={post.author.profile_photo || post.author.logo}
            initials={post.author.name?.slice(0, 2).toUpperCase()}
            size="md"
            pro={post.author.is_pro}
          />
          <div className={styles.authorInfo}>
            <span className={styles.authorName}>{post.author.name}</span>
            {post.author.headline && (
              <span className={styles.authorHeadline}>{post.author.headline}</span>
            )}
            <span className={styles.postMeta}>
              {[
                <span key="time" className={styles.timeAgo}>{timeAgo}</span>,
                post.visibility === "followers" && (
                  <Icon key="vis" icon="mdi:account-group-outline" width={12} height={12} />
                ),
                post.location && (
                  <span key="loc" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                    <Icon icon="mdi:map-marker-outline" width={12} height={12} />
                    <span className={styles.locationText}>
                      {post.location.name}{post.location.country_code ? `, ${post.location.country_code}` : ""}
                    </span>
                  </span>
                ),
              ]
                .filter(Boolean)
                .map((item, index, arr) => (
                  <span key={index} className={styles.metaGroup}>
                    {item}
                    {index < arr.length - 1 && <span className={styles.metaDot}>·</span>}
                  </span>
                ))}
            </span>
          </div>
        </Link>

        <div className={styles.headerRight}>
          {/* A post from someone they don't follow has to explain itself, or it
              reads as a bug. Only the feed endpoint sets feed_source, so this
              stays absent on profile/detail renders of the same card. */}
          {promoted && <PromotedLabel />}
          {!promoted && post.feed_source && post.feed_source !== "followed" && (
            <span className={styles.suggestedChip}>
              <Icon icon="mdi:compass-outline" width={12} height={12} aria-hidden="true" />
              <span>Suggested</span>
            </span>
          )}

          {/* ── More button — opens options sheet ──
              Every action inside that sheet (save, promote to highlight, edit,
              delete, report) needs an account, so on a public profile the button
              opens the login wall rather than a sheet of dead options. */}
          <button
            className={styles.moreBtn}
            type="button"
            aria-label="More options"
            onClick={() =>
              publicView
                ? publicView.openLoginWall("save posts from")
                : setShowOptions(true)
            }
          >
            <Icon icon="mdi:dots-horizontal" width={20} height={20} />
          </button>
        </div>
      </div>

      {/* ── Content ── */}
      <PostContent text={post.content} mentions={post.mentions ?? []} />

      {/* ── Media ── */}
      {post.media.length > 0 && (
        <div className={styles.mediaWrap}>
          <MediaCarousel
            media={post.media}
            postId={post.id}
            onOpenViewer={openViewer}
          />
        </div>
      )}

      {/* ── Stats row ── */}
      {(post.likes_count > 0 || post.comments_count > 0) && (
        <div className={styles.statsRow}>
          {post.likes_count > 0 && (
            <button
              type="button"
              className={`${styles.statItem} ${styles.likesBtn}`}
              onClick={() => setShowLikes(true)}
              aria-label={`View ${post.likes_count} reactions`}
            >
              <span className={styles.reactionIcons}>
                {topReactions.length > 0
                  ? topReactions.map((r) => (
                    <span key={r.type} className={styles.reactionIconBubble} title={r.type}>
                      <Icon icon={r.icon} width={13} height={13} color={r.color} />
                    </span>
                  ))
                  : (
                    <span className={styles.reactionIconBubble}>
                      <Icon icon={DEFAULT_REACTION.icon} width={13} height={13} />
                    </span>
                  )}
              </span>
              <span className={styles.statCount}>{fmtCount(post.likes_count)}</span>
            </button>
          )}
          {post.comments_count > 0 && (
            <button
              className={`${styles.statItem} ${styles.statItemBtn}`}
              onClick={() => setShowComments(!showComments)}
            >
              {fmtCount(post.comments_count)} comment{post.comments_count !== 1 ? "s" : ""}
            </button>
          )}
        </div>
      )}

      {/* ── Actions ── */}
      <PostActions
        post={post}
        queryParams={queryParams}
        onCommentClick={() => setShowComments(!showComments)}
      />

      {/* ── Overlays ──
          ONE presence for the card's overlays (a feed renders many cards), a
          stable key each, so every one plays its exit before it unmounts and
          options → edit can cross. */}
      <OverlayPresence>
        {/* Comments (bottom sheet / desktop modal) */}
        {showComments && (
          <PostComments
            key="comments"
            postId={post.id}
            commentsCount={post.comments_count}
            isPostOwner={isOwn}
            onClose={() => setShowComments(false)}
          />
        )}

        {/* Options sheet */}
        {showOptions && (
          <PostOptionsSheet
            key="options"
            postId={post.id}
            isOwn={isOwn}
            isPreview={isPreview}
            isSaved={post.is_saved ?? false}
            promotableVideos={promotableVideos}
            onClose={() => setShowOptions(false)}
            onEdit={() => setShowEdit(true)}
            author={author}
            boost={boostOption}
          />
        )}

        {/* Edit modal */}
        {showEdit && (
          <EditPostModal key="edit" post={post} onClose={() => setShowEdit(false)} />
        )}

        {/* Reactions list modal */}
        {showLikes && (
          <PostLikesModal
            key="likes"
            postId={post.id}
            totalCount={post.likes_count}
            onClose={() => setShowLikes(false)}
          />
        )}

        {/* Full-screen viewer (single-post fallback)
            Lists that swipe between posts wrap their cards in a
            PostViewerProvider and open THAT viewer instead (see openViewer).
            Portalled, but rendered from INSIDE the card so the public-profile
            context (login wall) reaches it. */}
        {viewerSlide !== null && (
          <PostViewer
            key="viewer"
            posts={[post]}
            initialPostId={post.id}
            initialSlide={viewerSlide}
            onClose={() => setViewerSlide(null)}
            queryParams={queryParams}
            isPreview={isPreview}
          />
        )}
      </OverlayPresence>

    </article>
  )
}

// Memoized: in the infinite feeds the `post` reference is stable across page
// appends (React Query structural sharing) and callers pass a stable
// `queryParams`, so existing cards skip re-render when a new page loads. A
// caller that passes a fresh queryParams object each render defeats this — keep
// those references stable at the call site.
export default memo(PostCard)