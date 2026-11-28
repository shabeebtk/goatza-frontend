import api, { withActor, type RequestActor } from "@/core/api/axios"
import type { PendingPublication } from "@/shared/services/publications"

// ── Types ────────────────────────────────────────────────────

export type PostMediaType = "image" | "video"
export type PostVisibility = "public" | "followers"
export type PostType = "normal"

/**
 * The `location` block on a post create/edit (docs/PLACES_MIGRATION.md 5.4).
 *
 * `provider` + `external_id` identify the shared Location row. They are what
 * make one "Kannur Stadium" a single row rather than one per post, and what the
 * coordinate-refresh job follows when it re-fetches a place's point.
 */
export type PostLocation = {
  provider:     "google"
  name:         string
  type:         string
  city?:        string
  state?:       string
  country?:     string
  country_code: string
  latitude:     number
  longitude:    number
  external_id:  string
}

export type PostMediaPayload = {
  file_url: string
  public_id: string
  media_type: PostMediaType
  /** The 640px copy uploaded alongside the image, as its own object. */
  thumbnail_url?: string
  duration?: number          // seconds, video only
  /**
   * Measured client-side. The server stopped reading these off the provider
   * off the storage provider, so it is the client or nothing.
   */
  width?: number
  height?: number
  size_bytes?: number
  order: number
}

export type CreatePostPayload = {
  content: string
  post_type: PostType
  visibility: PostVisibility
  sport_id?: string
  media?: PostMediaPayload[]
  location?:  PostLocation
}

export type PostMedia = {
  /** PostMedia id — what "Add to Highlights" sends as `source_media_id`. */
  id: string
  file_url: string
  media_type: "image" | "video"
  thumbnail_url: string
  duration: number | null
  /** Intrinsic pixel dimensions, extracted server-side. Null for legacy/failed rows. */
  width: number | null
  height: number | null
  order: number
}

export type PostSport = {
  id: string
  name: string
  icon_name: string
  icon_url: string
}

export type ReactionType = "like" | "fire" | "respect" | "funny"

export type PostReaction = {
  is_reacted: boolean
  type: ReactionType | null
}

export type Post = {
  id: string
  content: string
  post_type: string
  visibility: string
  likes_count: number
  likes_breakdown: Record<string, number>
  comments_count: number
  created_at: string
  author: PostAuthor
  author_type: string
  media: PostMedia[]
  sport: PostSport | null
  reaction: PostReaction
  location?: PostLocation | null
  /**
   * Handles the backend RESOLVED out of `content`. The client linkifies only
   * these, so an unresolved "@nobody" stays plain text. Optional because older
   * cached payloads predate the field.
   */
  mentions?: PostMention[]
  /**
   * Whether the ACTIVE ACTOR saved this post — a person and an org they run
   * have separate saves. Optional because older cached payloads predate it.
   */
  is_saved?: boolean
  /**
   * Which candidate source put this post in the HOME FEED. Null on every other
   * listing (profile, explore, search), which is why the feed renders the
   * "Suggested" chip only when this is present and not "followed".
   */
  feed_source?: FeedSource | null
}

/** Home-feed candidate sources — see the feed ranking spec §3.4. */
export type FeedSource = "followed" | "trending" | "interest"

export type PostMention = {
  username: string
  type: "user" | "organization"
}


export type PostAuthor = {
  id: string
  username: string
  name: string
  /** User authors expose `profile_photo`; organization authors expose `logo`. */
  profile_photo?: string
  logo?: string
  headline: string
  /** On a paid plan. Absent on an older cached payload, which is no. */
  is_pro?: boolean
}


export type PostsListResponse = {
  count: number
  limit: number
  offset: number
  results: Post[]
}
 



// ── User sport for selector ───────────────────────────────────

export type PostUserSport = {
  id: string             // user_sport id
  sport: {
    id: string
    name: string
    icon_name: string
  }
  is_primary: boolean
  experience_level: string
}

// ── API calls ─────────────────────────────────────────────────

export const createPostApi = async (
  payload: CreatePostPayload,
  actor?: RequestActor
): Promise<Post> => {
  const res = await api.post("/posts/create", payload, withActor(actor))
  return res.data.data
}

// ── Create, when the media may still be converting ────────────

/**
 * A media item that names a server-side conversion instead of a ready file
 * (shared/services/sourceUpload.ts). The server swaps in the job's outputs.
 */
export type PostMediaJobPayload = {
  media_job_id: string
  order: number
}

export type SubmitPostPayload = Omit<CreatePostPayload, "media"> & {
  media?: (PostMediaPayload | PostMediaJobPayload)[]
}

/**
 * What a create became: the post, now (200 — every file was ready, exactly
 * as `createPostApi`), or a publication the server will finish itself when
 * its jobs are done (202).
 */
export type SubmitPostResult =
  | { kind: "created"; postId: string }
  | { kind: "pending"; publication: PendingPublication }

/** `actor`: the account the post was written as — see axios.ts, RequestActor. */
export const submitPostApi = async (
  payload: SubmitPostPayload,
  actor?: RequestActor
): Promise<SubmitPostResult> => {
  const res = await api.post("/posts/create", payload, withActor(actor))
  const data = res.data?.data ?? {}
  if (res.status === 202 && data.pending_publication) {
    return { kind: "pending", publication: data.pending_publication as PendingPublication }
  }
  return { kind: "created", postId: String(data.post_id) }
}

// ── Edit post (text fields only — media is never changed) ─────
// `location`: omit = leave unchanged · null = clear · object = set.
// `sport_id`: null/"" clears the sport.
export type UpdatePostPayload = {
  post_id: string
  content: string
  visibility: PostVisibility
  sport_id?: string | null
  location?: PostLocation | null
}

export const updatePostApi = async (payload: UpdatePostPayload): Promise<Post> => {
  const res = await api.patch("/posts/update", payload)
  return res.data.data
}

export const getMyPostSportsApi = async (): Promise<PostUserSport[]> => {
  const res = await api.get("/sports/user/me/sport/list")
  return res.data.data
}


// ── Params ────────────────────────────────────────────────────
 
export type FetchPostsParams = {
  username?: string   // filter by user; omit for feed
  post_id?: string    // filter by post id
  limit?: number
  offset?: number
}
 
// ── API ───────────────────────────────────────────────────────
 
export const fetchPostsApi = async (
  params: FetchPostsParams
): Promise<PostsListResponse> => {
  const res = await api.get("/posts/list", { params: { limit: 10, ...params } })
  return res.data.data
}
 
export type ToggleLikePayload = {
  post_id: string
  type: ReactionType
}

export type ToggleLikeResponse = {
  post_id: string
  is_liked: boolean
  type: ReactionType | null
  likes_count: number
  likes_breakdown: Record<string, number>
}

export const toggleLikeApi = async (payload: ToggleLikePayload): Promise<ToggleLikeResponse> => {
  const res = await api.post(`/posts/like`, payload)
  return res.data.data
}

// ── Save / unsave ─────────────────────────────────────────────

export type ToggleSaveResponse = {
  post_id: string
  is_saved: boolean
}

/** Toggles for the ACTIVE ACTOR — the actor headers decide whose save it is. */
export const savePostApi = async (
  payload: { post_id: string }
): Promise<ToggleSaveResponse> => {
  const res = await api.post(`/posts/save`, payload)
  return res.data.data
}

// ── Post likes / reactions list ───────────────────────────────

/** Actor (user or org) who reacted — shape mirrors the mini serializers. */
export type PostLikeActor = {
  id: string
  username: string
  name: string
  /** User actors expose `profile_photo`; org actors expose `logo`. */
  profile_photo?: string
  logo?: string
  headline?: string
  /** Org actors only. */
  is_verified?: boolean
}

export type PostLike = {
  actor: PostLikeActor
  actor_type: "user" | "organization"
  liked_at: string
  type: ReactionType
}

export type PostLikesResponse = {
  count: number
  limit: number
  offset: number
  results: PostLike[]
}

export const fetchPostLikesApi = async (params: {
  post_id: string
  limit?: number
  offset?: number
}): Promise<PostLikesResponse> => {
  const res = await api.get(`/posts/likes/list`, { params: { limit: 20, ...params } })
  return res.data.data
}

export type CreateCommentPayload = {
  post_id: string
  comment: string
  parent_id?: string
}

export const createCommentApi = async (payload: CreateCommentPayload) => {
  const res = await api.post(`/posts/comments/create`, payload)
  return res.data.data
}

export type CommentActor = {
  id: string
  username: string
  name: string
  /** Present for user actors. */
  profile_photo?: string
  /** Present for organization actors. */
  logo?: string
  /** Present only for organization actors (club/academy/…) — used to detect org vs user. */
  type?: string
  headline: string
}

export type ReplyPreview = {
  id: string
  comment: string
  actor: CommentActor
  reply_to: CommentActor | null
  created_at: string
}

export type PostComment = {
  id: string
  comment: string
  created_at: string
  actor: CommentActor
  actor_type: string
  replies_count: number
  replies_preview: ReplyPreview[]
}

export type CommentsListResponse = {
  count: number
  limit: number
  offset: number
  results: PostComment[]
}

export const fetchCommentsApi = async (params: { post_id: string, limit?: number, offset?: number }): Promise<CommentsListResponse> => {
  const res = await api.get(`/posts/comments/list`, { params: { limit: 20, ...params } })
  return res.data.data
}

export const fetchRepliesApi = async (params: { parent_id: string, limit?: number, offset?: number }): Promise<{ results: PostComment[] }> => {
  const res = await api.get(`/posts/comments/list/replies`, { params: { limit: 20, ...params } })
  return res.data.data
}

export const deleteCommentApi = async (commentId: string) => {
  const res = await api.delete(`/posts/comments/delete`, {
    params: { comment_id: commentId },
  })
  return res.data.data
}



// DELETE POST 

export const deletePostApi = async (postId: string) => {
  const res = await api.delete("/posts/delete", {
    params: { post_id: postId },
  })
  return res.data.data
}