import { isAxiosError } from "axios"
import api from "@/core/api/axios"

// ── Types ────────────────────────────────────────────────────

export type Relationship = {
  is_me: boolean
  is_following: boolean
  is_followed_by: boolean
  is_connected: boolean
  /**
   * A block exists in EITHER direction — the flag that swaps Follow/Message
   * for the blocked state. Symmetric on purpose: the blocked party must not be
   * able to tell which side blocked.
   *
   * In practice a viewer who was blocked never sees this profile at all (the
   * endpoint 404s for them), so in the payloads the client actually receives
   * this is true only for the blocker.
   */
  is_blocked: boolean
  /** THIS viewer did the blocking — the only case that offers Unblock. */
  is_blocked_by_me: boolean
}

export type PrimarySport = {
  sport: string
  icon_name: string
  experience_level: string
  primary_position: string | null
}

/**
 * Location shape returned by the API.
 *
 * Coordinates are optional because the PUBLIC profile payload deliberately
 * omits them — an exact point for a named individual, on a page anyone can
 * scrape, is a safety problem (see the backend's public serializer). Nothing
 * on the profile renders them; only `name`, `city` and `country_code` are read.
 */
export type UserLocation = {
  name: string
  city: string
  country_code: string
  latitude?: number
  longitude?: number
}

/**
 * Location shape sent to the API (superset of UserLocation).
 *
 * Matches docs/PLACES_MIGRATION.md 5.4. `provider` + `external_id` are the
 * shared Location row's identity — the backend looks a place up by that pair,
 * so without them every save mints a duplicate row and the coordinate-refresh
 * job has nothing to re-fetch by.
 *
 * `name` here is the SHORT city name, not the full label, which is what the
 * profile has always displayed. (The waitlist deliberately sends the full label
 * in the same field — see features/join/types.ts.)
 */
export type LocationPayload = {
  provider: "google"
  name: string
  type: "city"
  city: string
  state: string
  country: string
  country_code: string
  latitude: number
  longitude: number
  external_id: string
}

/**
 * A profile as the profile page renders it.
 *
 * Several fields are optional because the same component renders two payloads:
 * the authenticated `/user/<username>/details` response, and the anonymous
 * `/public/profile/<username>` one. The public payload is a strict subset —
 * no email, no verification flags, no raw birthdate — so anything it omits is
 * optional here and every read site must tolerate its absence.
 */
export type UserProfile = {
  id: string
  username: string
  /**
   * Whether /matches/summary/<username> and /training/summary/<username>
   * would answer 200 for this viewer — the server asks the same rule the two
   * endpoints use. Only on `/user/<username>/details`; absent on the own
   * `/user/details` payload and on an older backend, where the sections fall
   * back to asking (a 404 there is "nothing to show", never retried).
   */
  match_summary_visible?: boolean
  training_summary_visible?: boolean
  /** On a paid plan. Absent on an older cached payload, which is no. */
  is_pro?: boolean
  /** Absent on the public payload — never sent to a logged-out visitor. */
  email?: string
  role: string
  name: string
  profile_photo: string
  cover_photo: string
  headline: string
  about: string
  height_cm: number | null
  weight_kg: number | null
  gender?: string | null
  /** ISO date "YYYY-MM-DD" or null. Absent on the public payload. */
  birthdate?: string | null
  /**
   * May this person set their own date of birth right now: until onboarding is
   * done, then once more only if none is on file. From GET /user/details and the
   * profile update, never /user/<username>/details.
   */
  can_edit_birthdate?: boolean
  /**
   * Server-derived age band ("U17" / "Senior"). Present on the public payload
   * INSTEAD of `birthdate`; the authenticated payload sends the date and the
   * client derives the same badge with ageGroupBadge().
   */
  age_group?: string | null
  location: UserLocation | null
  // Numbers on the public payload, strings on the authenticated one (which
  // serializes them through CharField). Every read site goes through Number().
  followers_count: string | number
  following_count: string | number
  connections_count: string | number
  /** Absent on the public payload. */
  is_email_verified?: boolean
  /**
   * The owner's own privacy setting, sent only on the authenticated payload.
   * Drives the Settings toggle; it governs the logged-out web view only.
   */
  is_public_profile?: boolean
  created_at: string
  primary_sport: PrimarySport | null
  relationship?: Relationship
  /**
   * Top-level twin of `relationship.is_blocked_by_me`, sent by the profile
   * endpoints. Present so the shell can decide what to render without
   * depending on `relationship` having been included.
   */
  is_blocked_by_me?: boolean
}

export type UsernameAvailability = {
  /** The normalized handle the server checked. */
  username: string
  /** False for a handle that could never be allowed; `message` says why. */
  valid: boolean
  available: boolean
  /** A free handle to offer instead — only on a taken `for: "organization"` check. */
  suggestion?: string
  message?: string
}

export type UsernameCheckOptions = {
  /**
   * Whose handle this is. "organization": the person's OWN handle counts as
   * taken (it is theirs, not the page's), and only `orgId`'s current handle is
   * ignored, for a rename. Absent: the person's own handle counts as free.
   */
  for?: "organization"
  /** The org being renamed. The server ignores it unless the caller belongs to it. */
  orgId?: string
}

/** Only include fields that actually changed — empty string clears in backend */
export type UpdateProfileDataPayload = {
  username?: string
  name?: string
  headline?: string
  about?: string
  height_cm?: number | null
  weight_kg?: number | null
  gender?: string | null
  /** ISO date "YYYY-MM-DD". Refused once locked, and it can never be cleared. */
  birthdate?: string | null
  location?: LocationPayload | null
}

/**
 * `guardian_required` sits beside the user rather than inside it, the same key
 * and shape as /user/verify/otp and /user/role: true when the date just saved
 * made this a minor's account, and the parent screen has to take over.
 */
export type UpdateProfileDataResponse = UserProfile & {
  guardian_required?: boolean
}

export type UpdateProfileLegacyPayload = {
  name?: string
  headline?: string
  about?: string
}

// ── Profile API ──────────────────────────────────────────────

export const getMyProfileApi = async (): Promise<UserProfile> => {
  const res = await api.get("/user/details", { params: { list_type: "full" } })
  return res.data.data
}

export const getUserProfileApi = async (username: string): Promise<UserProfile> => {
  const res = await api.get(`/user/${username}/details`, { params: { list_type: "full" } })
  return res.data.data
}

export const updateProfileApi = async (
  data: UpdateProfileLegacyPayload
): Promise<UserProfile> => {
  const res = await api.patch("/user/details", data)
  return res.data.data
}

export const updateProfileDataApi = async (
  data: UpdateProfileDataPayload
): Promise<UpdateProfileDataResponse> => {
  const res = await api.patch("/user/update/profile/data", data)
  return res.data.data
}

/**
 * Is `username` free? An INVALID handle is an answer, not a failure: the
 * server's 400 comes back as `valid: false` with its reason in `message`.
 * Only a network error or a 5xx throws.
 */
export const checkUsernameApi = async (
  username: string,
  options: UsernameCheckOptions = {}
): Promise<UsernameAvailability> => {
  const params: Record<string, string> = { username }
  if (options.for) params.for = options.for
  if (options.orgId) params.org_id = options.orgId

  try {
    const res = await api.get("/user/check/username/availability", { params })
    const data = res.data?.data ?? {}
    if (!res.data?.success) {
      return { username, valid: true, available: false, message: res.data?.message }
    }
    return {
      username: data.username ?? username,
      valid: data.valid !== false,
      available: !!data.available,
      ...(data.suggestion ? { suggestion: String(data.suggestion) } : {}),
      ...(res.data?.message ? { message: String(res.data.message) } : {}),
    }
  } catch (err) {
    if (isAxiosError(err) && err.response?.status === 400) {
      const body = err.response.data as
        | { message?: string; data?: { username?: string; valid?: boolean } }
        | undefined
      // "username is required" is a 400 too, without `valid` — still invalid.
      return {
        username: body?.data?.username ?? username.trim().toLowerCase(),
        valid: false,
        available: false,
        message: body?.message || "This username is not allowed",
      }
    }
    throw err
  }
}

// ── Connections API ──────────────────────────────────────────

export type FollowPayload = {
  target_type: "user"
  target_id: string
}

export const followUserApi = async (payload: FollowPayload): Promise<void> => {
  await api.post("/connections/user/follow", payload)
}

export const unfollowUserApi = async (payload: FollowPayload): Promise<void> => {
  await api.post("/connections/user/unfollow", payload)
}