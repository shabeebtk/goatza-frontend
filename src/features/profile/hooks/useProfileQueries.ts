import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  getMyProfileApi,
  getUserProfileApi,
  updateProfileApi,
  updateProfileDataApi,
  checkUsernameApi,
  followUserApi,
  unfollowUserApi,
  type UpdateProfileLegacyPayload,
  type UpdateProfileDataPayload,
  type UserProfile,
  type UsernameCheckOptions,
} from "../services/profile.api"
import { invalidateProfileScoredRecruitments } from "@/features/recruitments/hooks/useRecruitments"

// ── Query keys ───────────────────────────────────────────────

export const profileKeys = {
  me:   ()           => ["profile", "me"]       as const,
  user: (u: string)  => ["profile", "user", u]  as const,
}

// ── Queries ──────────────────────────────────────────────────

export const useMyProfile = (enabled = true) =>
  useQuery({
    queryKey: profileKeys.me(),
    queryFn:  getMyProfileApi,
    staleTime: 1000 * 60 * 5,
    enabled,
  })

/**
 * `enabled` is opt-out, not opt-in: the public profile page already has the
 * whole payload from its server render and must NOT fire this — the endpoint
 * is IsAuthenticated, so an anonymous visitor would get a 401 and an error
 * state under a page that is already correct.
 */
export const useUserProfile = (username: string, enabled = true) =>
  useQuery({
    queryKey: profileKeys.user(username),
    queryFn:  () => getUserProfileApi(username),
    enabled:  !!username && enabled,
    staleTime: 1000 * 60 * 2,
  })

// ── Legacy text update ───────────────────────────────────────

export const useUpdateProfile = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: UpdateProfileLegacyPayload) => updateProfileApi(data),
    onSuccess:  (updated) => {
      qc.setQueryData<UserProfile>(profileKeys.me(), updated)
      invalidateProfileScoredRecruitments(qc)
    },
  })
}

// ── Full profile data update (new) ───────────────────────────

export const useUpdateProfileData = (username: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: UpdateProfileDataPayload) => updateProfileDataApi(data),
    onSuccess: (updated) => {
      // Seed the "me" cache
      qc.setQueryData<UserProfile>(profileKeys.me(), updated)

      // Seed the old username key with fresh data — do NOT removeQueries here.
      // The component is still mounted during the route transition, and removing
      // an active observer's key triggers an immediate refetch (stale request).
      qc.setQueryData<UserProfile>(profileKeys.user(username), updated)

      // If username changed, also seed the new key so the incoming page load is instant.
      if (updated.username !== username) {
        qc.setQueryData<UserProfile>(profileKeys.user(updated.username), updated)
      }

      // Birthdate and location are scored — the recruitment surfaces built
      // from them (and the "complete your profile" prompt naming them) are
      // stale the moment this succeeds.
      invalidateProfileScoredRecruitments(qc)
    },
  })
}

// ── Username availability (debounced externally) ─────────────
// Returns a regular async function — call from form's onChange after debounce.
// We don't use useQuery here because it's imperative / on-demand.

export const useCheckUsername = (options?: UsernameCheckOptions) =>
  useMutation({
    mutationFn: (username: string) => checkUsernameApi(username, options),
  })

// ── Photo upload ─────────────────────────────────────────────
// (stays in usePhotoUpload.ts — no change needed)

// ── Follow / Unfollow ────────────────────────────────────────

export const useFollowUser = (username: string) => {
  const qc  = useQueryClient()
  const key = profileKeys.user(username)

  const follow = useMutation({
    mutationFn: (targetId: string) =>
      followUserApi({ target_type: "user", target_id: targetId }),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<UserProfile>(key)
      qc.setQueryData<UserProfile>(key, (old) =>
        old ? {
          ...old,
          followers_count: String(Number(old.followers_count) + 1),
          relationship: old.relationship
            ? { ...old.relationship, is_following: true }
            : undefined,
        } : old
      )
      return { prev }
    },
    onError:   (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev) },
    onSettled: ()             => { qc.invalidateQueries({ queryKey: key }) },
  })

  const unfollow = useMutation({
    mutationFn: (targetId: string) =>
      unfollowUserApi({ target_type: "user", target_id: targetId }),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<UserProfile>(key)
      qc.setQueryData<UserProfile>(key, (old) =>
        old ? {
          ...old,
          followers_count: String(Math.max(0, Number(old.followers_count) - 1)),
          relationship: old.relationship
            ? { ...old.relationship, is_following: false }
            : undefined,
        } : old
      )
      return { prev }
    },
    onError:   (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev) },
    onSettled: ()             => { qc.invalidateQueries({ queryKey: key }) },
  })

  return { follow, unfollow }
}