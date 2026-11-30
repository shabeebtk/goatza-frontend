import { InfiniteData, useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useAuthStore } from "@/store/auth.store"
import {
  fetchRecruitmentsApi,
  fetchRecruitmentDetailApi,
  fetchMyApplicationsApi,
  fetchRecruitmentDiscoverApi,
  DISCOVER_SECTIONS,
  type FetchRecruitmentsParams,
  type RecruitmentsListResponse,
  type RecruitmentDiscoverResponse,
  type FetchMyApplicationsParams,
  type MyApplicationsResponse,
} from "../services/recruitments.api"
import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import {
  createRecruitmentApi,
  updateRecruitmentApi,
  changeRecruitmentStatusApi,
  getDeleteCheckApi,
  deleteRecruitmentApi,
  applyRecruitmentApi,
  fetchRecruitmentApplicantsApi,
  fetchApplicationDetailApi,
  withdrawApplicationApi,
  submitTrialFeedbackApi,
  bulkUpdateApplicationStatusApi,
  updateApplicationStatusApi,
  updateApplicationFeeApi,
  bulkUpdateApplicationFeeApi,
  type CreateRecruitmentPayload,
  type RecruitmentPayload,
  type RecruitmentStatus,
  type ApplyRecruitmentPayload,
  type RecruitmentApplicantsResponse,
  type FetchRecruitmentApplicantsParams,
  type BulkStatusTarget,
  type SingleStatusTarget,
  type TrialFeedbackPayload,
  type Recruitment,
  type RecruitmentDetail,
} from "../services/recruitments.api"
import {
  toggleSaveRecruitmentApi,
  type SavedRecruitmentsResponse,
} from "../services/saved.api"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { mapPromotedInPages, mapPromotedItems } from "@/features/boosts/promoted"
import type { PromotedItem } from "@/features/boosts/types"
import type { FeedListResponse } from "@/features/feed/api/feed.api"
import { useOrgDetail } from "@/features/organization/hooks/useOrganizations"
import { ORG_PERMISSIONS, hasOrgPermission } from "@/shared/permissions/orgPermissions"


// ── Query keys ────────────────────────────────────────────────

export const recruitmentKeys = {
  list: (p: FetchRecruitmentsParams) => ["recruitments", "list", p] as const,
  detail: (id: string) => ["recruitments", "detail", id] as const,
  // Scoped by actor: the discover payload is personalized to whoever asked for
  // it, and an actor switch must not hand a player their club's rails (or the
  // other way round) out of cache.
  discover: (actorKey: string, p: { max_distance_km?: number }) =>
    ["recruitments", "discover", actorKey, p] as const,
}

/**
 * Every recruitment surface whose CONTENTS depend on the viewer's profile.
 *
 * Discover and the ranked "All" tab are scored from the four profile fields
 * (sport, positions, birthdate, location) — sport alone is worth +40 of a ~100
 * point scale — and the same four now key the server's own 10-minute cache, so
 * a profile edit misses there and rebuilds. This is the client half of that:
 * without it the query cache would keep serving the old payload, prompt and
 * ranking included, until its own staleTime lapsed.
 *
 * Prefix keys on purpose: discover is additionally scoped by actor and by the
 * distance filter, and every one of those variants is equally stale.
 */
export const invalidateProfileScoredRecruitments = (qc: QueryClient) => {
  qc.invalidateQueries({ queryKey: ["recruitments", "discover"] })
  qc.invalidateQueries({ queryKey: ["recruitments", "list"] })
}

export const applicantKeys = {
  list: (recruitmentId: string, p: FetchRecruitmentApplicantsParams) =>
    ["recruitments", "applicants", recruitmentId, p] as const,
  detail: (applicationId: string) =>
    ["recruitments", "application", applicationId] as const,
}

export const myApplicationKeys = {
  list: (p: FetchMyApplicationsParams) =>
    ["recruitments", "my-applications", p] as const,
}

// ── Infinite list ──────────────────────────────────────────────

const LIMIT = 10

/**
 * `enabled` is opt-out: the public org profile already has its listings from
 * the server render and must not fire this — /recruitments/list is
 * IsAuthenticated.
 */
export const useRecruitmentsList = (
  params: FetchRecruitmentsParams = {},
  limit = LIMIT,
  enabled = true
) =>
  useInfiniteQuery<RecruitmentsListResponse, Error>({
    queryKey: recruitmentKeys.list({ ...params, limit }),
    queryFn: ({ pageParam = 0 }) =>
      fetchRecruitmentsApi({ ...params, limit, offset: pageParam as number }),
    enabled,
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const fetched = allPages.reduce((sum, p) => sum + p.results.length, 0)
      return fetched < lastPage.count ? fetched : undefined
    },
    staleTime: 1000 * 60 * 5,
  })

// ── Discover (§4) ─────────────────────────────────────────────

/**
 * The four personalized rails. Never errors on a thin profile — an org actor
 * or a sportless player gets the same shape back with `is_personalized: false`,
 * which is what drives the profile-completion prompt.
 *
 * `staleTime` matches the server's own 10-minute cache: refetching sooner
 * would just re-read the same cached payload over the network.
 */
export const useRecruitmentDiscover = (params: { max_distance_km?: number } = {}) => {
  const actorType = useAuthStore((s) => s.actorType)
  const actorId = useAuthStore((s) => s.actorId)
  const userId = useAuthStore((s) => s.user?.id)
  const actorKey =
    actorType === "organization" ? `org:${actorId ?? ""}` : `user:${userId ?? ""}`

  return useQuery<RecruitmentDiscoverResponse, Error>({
    queryKey: recruitmentKeys.discover(actorKey, params),
    queryFn: () => fetchRecruitmentDiscoverApi(params),
    staleTime: 1000 * 60 * 10,
  })
}

// ── Save / unsave (shortlist) ─────────────────────────────────

/** The shortlist is per-actor, exactly like the saved-posts list. */
export const savedRecruitmentKeys = {
  list: (actorType: string, actorId: string | null) =>
    ["recruitments", "saved", actorType, actorId] as const,
  all: ["recruitments", "saved"] as const,
}

type RecruitmentPages = InfiniteData<{ results: Recruitment[] }>

// Every cache that holds `Recruitment[]` under `pages[].results`. The bookmark
// can be on screen in more than one of them at a time (the "All" tab behind a
// modal, the org profile behind a route), so a flip has to reach all of them or
// the user sees two different truths on two screens.
// `["recruitments","saved"]` is deliberately NOT here — see the remover below.
const RECRUITMENT_LIST_CACHE_KEYS = [["recruitments", "list"]] as const
// Every actor's home feed: its pages can carry a Promoted trial.
const FEED_LIST_KEY = ["feed", "list"]
// What a save flip reads: an organic row or a Promoted trial's item.
type SavableRow = { id: string; is_saved?: boolean }

export const useToggleSaveRecruitment = () => {
  const qc = useQueryClient()
  const toast = useToast()

  return useMutation({
    mutationFn: (recruitmentId: string) =>
      toggleSaveRecruitmentApi(recruitmentId),

    onMutate: async (recruitmentId: string) => {
      await Promise.all(
        [
          ...RECRUITMENT_LIST_CACHE_KEYS,
          ["recruitments", "discover"],
          FEED_LIST_KEY,
          savedRecruitmentKeys.all,
        ].map((queryKey) => qc.cancelQueries({ queryKey: [...queryKey] }))
      )
      const flipSaved = <T extends { id: string; is_saved?: boolean }>(r: T): T =>
        r.id === recruitmentId ? { ...r, is_saved: !r.is_saved } : r

      // Read the current value off the cache rather than trusting a
      // caller-supplied one, so a double-tap can't desync from what is
      // rendered.
      const flip = (
        old: RecruitmentPages | undefined
      ): RecruitmentPages | undefined => {
        if (!old?.pages) return old
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            results: page.results.map((r) =>
              r.id === recruitmentId ? { ...r, is_saved: !r.is_saved } : r
            ),
          })),
        }
      }

      for (const queryKey of RECRUITMENT_LIST_CACHE_KEYS) {
        qc.setQueriesData<RecruitmentPages>({ queryKey: [...queryKey] }, flip)
      }

      // Discover is NOT an infinite list — it is one object of four rails, and
      // the same recruitment can only be in one of them (the server dedups),
      // but flipping all four costs nothing and needs no lookup. Its Promoted
      // trials (`promoted`, drawn from `item`) flip too. A rail that did not
      // change keeps its reference, and so does the object when nothing did.
      qc.setQueriesData<RecruitmentDiscoverResponse>(
        { queryKey: ["recruitments", "discover"] },
        (old) => {
          if (!old) return old
          let changed = false
          const next = { ...old }
          for (const section of DISCOVER_SECTIONS) {
            const rail = old[section] ?? []
            if (!rail.some((r) => r.id === recruitmentId)) continue
            next[section] = rail.map(flipSaved)
            changed = true
          }
          const promoted = mapPromotedItems<PromotedItem, SavableRow>(
            old.promoted,
            "trial",
            flipSaved
          )
          if (promoted !== old.promoted) {
            next.promoted = promoted ?? undefined
            changed = true
          }
          return changed ? next : old
        }
      )

      // The home feed's Promoted trials live in its pages' `promoted`.
      qc.setQueriesData<InfiniteData<FeedListResponse>>(
        { queryKey: FEED_LIST_KEY },
        (old) =>
          mapPromotedInPages<InfiniteData<FeedListResponse>, SavableRow>(old, "trial", flipSaved)
      )

      // The open detail page, if this was tapped from there.
      qc.setQueriesData<RecruitmentDetail>(
        { queryKey: recruitmentKeys.detail(recruitmentId) },
        (old) => (old ? { ...old, is_saved: !old.is_saved } : old)
      )

      // On the Saved tab an unsave means the card no longer belongs there at
      // all — flipping a bookmark on a row that is about to vanish would just
      // flash. Saving from somewhere else is picked up by the invalidate in
      // onSuccess rather than guessed into position.
      qc.setQueriesData<InfiniteData<SavedRecruitmentsResponse>>(
        { queryKey: [...savedRecruitmentKeys.all] },
        (old) => {
          if (!old?.pages) return old
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              results: page.results.filter((r) => r.id !== recruitmentId),
            })),
          }
        }
      )

      // Same contract as useToggleLike in posts: no snapshot, onError refetches
      // the truth for every affected cache.
      return {}
    },

    onSuccess: () => {
      // No success toast, and that IS the divergence from posts: there the save
      // lives behind a ⋯ menu and nothing on the card moves, so the toast is
      // the only confirmation. Here the bookmark itself fills in — a toast on
      // top of it would be the app talking over its own UI.
      //
      // The shortlist's membership and ordering are the server's to decide
      // (newest-saved first), so it is refetched rather than reconstructed.
      qc.invalidateQueries({ queryKey: [...savedRecruitmentKeys.all] })
    },

    onError: (_e, recruitmentId) => {
      toast.show({
        title: "Couldn't update your saved recruitments",
        message: "Check your connection and try again.",
        variant: "error",
        duration: 4000,
      })
      for (const queryKey of [
        ...RECRUITMENT_LIST_CACHE_KEYS,
        ["recruitments", "discover"],
        FEED_LIST_KEY,
        savedRecruitmentKeys.all,
        recruitmentKeys.detail(recruitmentId),
      ]) {
        qc.invalidateQueries({ queryKey: [...queryKey] })
      }
    },
  })
}

// ── My applications (player) ──────────────────────────────────

const MY_APPLICATIONS_LIMIT = 20

export const useMyApplications = (params: FetchMyApplicationsParams = {}) =>
  useInfiniteQuery<MyApplicationsResponse, Error>({
    queryKey: myApplicationKeys.list({ ...params, limit: MY_APPLICATIONS_LIMIT }),
    queryFn: ({ pageParam = 0 }) =>
      fetchMyApplicationsApi({
        ...params,
        limit: MY_APPLICATIONS_LIMIT,
        offset: pageParam as number,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const fetched = allPages.reduce((sum, p) => sum + p.results.length, 0)
      return fetched < lastPage.count ? fetched : undefined
    },
    staleTime: 1000 * 60,
  })

// ── Detail ─────────────────────────────────────────────────────

export const useRecruitmentDetail = (recruitmentId: string) =>
  useQuery({
    queryKey: recruitmentKeys.detail(recruitmentId),
    queryFn: () => fetchRecruitmentDetailApi(recruitmentId),
    enabled: !!recruitmentId,
    staleTime: 1000 * 60 * 5,
  })


export const useCreateRecruitment = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateRecruitmentPayload) => createRecruitmentApi(payload),
    onSuccess: () => {
      // Invalidate all recruitment lists so they refresh
      queryClient.invalidateQueries({ queryKey: ["recruitments"] })
    },
  })
}

export const useUpdateRecruitment = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      recruitmentId,
      payload,
    }: {
      recruitmentId: string
      payload: RecruitmentPayload
    }) => updateRecruitmentApi(recruitmentId, payload),
    onSuccess: (_data, variables) => {
      // Refresh the edited recruitment's detail + all lists
      queryClient.invalidateQueries({
        queryKey: recruitmentKeys.detail(variables.recruitmentId),
      })
      queryClient.invalidateQueries({ queryKey: ["recruitments"] })
    },
  })
}

export const useChangeRecruitmentStatus = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      recruitmentId,
      status,
    }: {
      recruitmentId: string
      status: RecruitmentStatus
    }) => changeRecruitmentStatusApi(recruitmentId, status),
    onSuccess: (_data, variables) => {
      // Refresh the recruitment's detail (status pill) + all lists
      queryClient.invalidateQueries({
        queryKey: recruitmentKeys.detail(variables.recruitmentId),
      })
      queryClient.invalidateQueries({ queryKey: ["recruitments"] })
    },
  })
}

// ── Who may speak for the org ─────────────────────────────────

/**
 * Whether the signed-in member of `orgId` may speak FOR the club on a
 * recruitment: delete it, download its applicants. The server refuses everyone
 * else anyway, so this only decides what the UI offers.
 */
export const useCanSpeakForOrg = (orgId: string | undefined) => {
  const { data: org } = useOrgDetail(orgId ?? "", "id", !!orgId)
  return hasOrgPermission(org, ORG_PERMISSIONS.RECRUITMENTS_SPEAK)
}

// ── Delete (recruitments.speak) ───────────────────────────────

export const deleteCheckKey = (recruitmentId: string) =>
  ["recruitments", "delete-check", recruitmentId] as const

/**
 * Fetched only while the dialog is open, and never cached past it: who is
 * still waiting changes by the minute, and a stale "nobody to tell" would
 * delete without the note the server is about to demand.
 */
export const useDeleteCheck = (recruitmentId: string, enabled: boolean) =>
  useQuery({
    queryKey: deleteCheckKey(recruitmentId),
    queryFn: () => getDeleteCheckApi(recruitmentId),
    enabled: enabled && !!recruitmentId,
    staleTime: 0,
    gcTime: 0,
  })

export const useDeleteRecruitment = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ recruitmentId, note }: { recruitmentId: string; note?: string }) =>
      deleteRecruitmentApi(recruitmentId, note),
    onSuccess: (_data, { recruitmentId }) => {
      // Every list that can hold it: the org's own, the ranked/discover
      // rails, the shortlist, and its applicants.
      for (const queryKey of [
        ["recruitments", "list"],
        ["recruitments", "discover"],
        savedRecruitmentKeys.all,
        ["recruitments", "applicants", recruitmentId],
      ]) {
        queryClient.invalidateQueries({ queryKey: [...queryKey] })
      }
      // Stale, but NOT refetched: the page that shows it is the one being
      // left, and a refetch now would flash its 404 on the way out.
      queryClient.invalidateQueries({
        queryKey: recruitmentKeys.detail(recruitmentId),
        refetchType: "none",
      })
    },
  })
}

// ── Org-side applicants (read-only) ───────────────────────────

const APPLICANTS_LIMIT = 20

/**
 * Every param the list can send, paging aside. The WHOLE object is in the
 * query key, so each combination of tab, centre and filter is its own cached
 * page — and the download sheet reads the same object to ask for the same
 * rows.
 */
export type ApplicantsQueryParams = Omit<FetchRecruitmentApplicantsParams, "limit" | "offset">

export const useRecruitmentApplicants = (
  recruitmentId: string,
  params: ApplicantsQueryParams = {}
) =>
  useInfiniteQuery<RecruitmentApplicantsResponse, Error>({
    queryKey: applicantKeys.list(recruitmentId, { ...params, limit: APPLICANTS_LIMIT }),
    queryFn: ({ pageParam = 0 }) =>
      fetchRecruitmentApplicantsApi(recruitmentId, {
        ...params,
        limit: APPLICANTS_LIMIT,
        offset: pageParam as number,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const fetched = allPages.reduce((sum, p) => sum + p.results.length, 0)
      return fetched < lastPage.count ? fetched : undefined
    },
    enabled: !!recruitmentId,
    staleTime: 1000 * 60,
  })

export const useApplicationDetail = (applicationId: string | null) =>
  useQuery({
    queryKey: applicantKeys.detail(applicationId ?? ""),
    queryFn: () => fetchApplicationDetailApi(applicationId as string),
    enabled: !!applicationId,
    staleTime: 1000 * 60,
  })

// ── Apply (player) ────────────────────────────────────────────

export const useApplyRecruitment = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      recruitmentId,
      payload,
    }: {
      recruitmentId: string
      payload: ApplyRecruitmentPayload
    }) => applyRecruitmentApi(recruitmentId, payload),
    onSuccess: (_data, variables) => {
      // Refresh the recruitment's detail so my_application appears and the
      // apply CTA is replaced by the application-status banner.
      queryClient.invalidateQueries({
        queryKey: recruitmentKeys.detail(variables.recruitmentId),
      })
    },
  })
}

// ── Withdraw (player) ─────────────────────────────────────────

export const useWithdrawApplication = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      applicationId,
    }: {
      applicationId: string
      recruitmentId: string
    }) => withdrawApplicationApi(applicationId),
    onSuccess: (_data, variables) => {
      // Refetch detail so the banner flips to Withdrawn (+ Reapply). Never
      // optimistically flip — the server is authoritative.
      queryClient.invalidateQueries({
        queryKey: recruitmentKeys.detail(variables.recruitmentId),
      })
      // Also refresh any recruitment lists so cards elsewhere aren't stale.
      queryClient.invalidateQueries({ queryKey: ["recruitments"] })
    },
  })
}

// ── Org status changes (bulk + single) ────────────────────────

export const useBulkUpdateApplicationStatus = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      recruitmentId,
      applicationIds,
      status,
      note,
    }: {
      recruitmentId: string
      applicationIds: string[]
      status: BulkStatusTarget
      note?: string
    }) =>
      bulkUpdateApplicationStatusApi(recruitmentId, {
        applicationIds,
        status,
        note,
      }),
    onSuccess: (_data, variables) => {
      // Refresh rows + status_counts chips for every filter variation.
      queryClient.invalidateQueries({
        queryKey: ["recruitments", "applicants", variables.recruitmentId],
      })
    },
  })
}

export const useUpdateApplicationStatus = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      applicationId,
      status,
      note,
    }: {
      applicationId: string
      recruitmentId?: string
      status: SingleStatusTarget
      note?: string
    }) => updateApplicationStatusApi(applicationId, { status, note }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: applicantKeys.detail(variables.applicationId),
      })
      if (variables.recruitmentId) {
        queryClient.invalidateQueries({
          queryKey: ["recruitments", "applicants", variables.recruitmentId],
        })
      }
    },
  })
}

// ── Trial fee (org) ───────────────────────────────────────────
//
// Any org member may mark a fee. Both mutations invalidate the whole
// applicants tree for the recruitment, the same way a status change does:
// the flag shows on the row, and the fee filter's result set moves with it.

export const useUpdateApplicationFee = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      applicationId,
      feePaid,
    }: {
      applicationId: string
      recruitmentId?: string
      feePaid: boolean
    }) => updateApplicationFeeApi(applicationId, feePaid),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: applicantKeys.detail(variables.applicationId),
      })
      if (variables.recruitmentId) {
        queryClient.invalidateQueries({
          queryKey: ["recruitments", "applicants", variables.recruitmentId],
        })
      }
    },
  })
}

export const useBulkUpdateApplicationFee = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      recruitmentId,
      applicationIds,
      feePaid,
    }: {
      recruitmentId: string
      applicationIds: string[]
      feePaid: boolean
    }) =>
      bulkUpdateApplicationFeeApi(recruitmentId, { applicationIds, feePaid }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruitments", "applicants", variables.recruitmentId],
      })
    },
  })
}



// ── The player's own account of a trial ───────────────────────
//
// INVALIDATE-ONLY, no optimistic flip: the same policy every other write here
// follows (see statusTransitions.ts — the server stays authoritative and a 400
// must never leave a flipped answer on screen).
//
// Both the list and the detail carry `can_give_feedback`, so both have to be
// refetched or the prompt stays up next to the answer it just accepted.

export const useSubmitTrialFeedback = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      applicationId,
      payload,
    }: {
      applicationId: string
      /** Present when submitted from the recruitment page, so that detail
       *  (which embeds `my_application`) is refetched too. */
      recruitmentId?: string
      payload: TrialFeedbackPayload
    }) => submitTrialFeedbackApi(applicationId, payload),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruitments", "my-applications"],
      })
      if (variables.recruitmentId) {
        queryClient.invalidateQueries({
          queryKey: recruitmentKeys.detail(variables.recruitmentId),
        })
      }
    },
  })
}
