"use client"

import { useEffect } from "react"
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useAuthStore } from "@/store/auth.store"

import {
  getProfileViewSettingsApi,
  getProfileViewSummaryApi,
  getProfileViewsApi,
  recordProfileViewApi,
  setPrivateBrowsingApi,
} from "../services/profileViews.api"
import type {
  ProfileViewSettings,
  ProfileViewWindow,
  ProfileViewsFirstPage,
  ProfileViewsPage,
} from "../types"

/**
 * Everything under ["profileViews", userId]: the person's own numbers, list
 * and switch. Keyed by the person, so two people on one phone never share an
 * answer.
 */
export const profileViewKeys = {
  all: (userId: string) => ["profileViews", userId] as const,
  summary: (userId: string) => ["profileViews", userId, "summary"] as const,
  list: (userId: string, days: ProfileViewWindow) =>
    ["profileViews", userId, "list", days] as const,
  settings: (userId: string) => ["profileViews", userId, "settings"] as const,
}

/** The signed-in person's id while they act as themselves; null otherwise. */
function usePersonId(): string | null {
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const actorType = useAuthStore((s) => s.actorType)
  return actorType === "user" ? userId : null
}

// ── The tracker ───────────────────────────────────────────────

/**
 * (active actor, username) pairs already sent this page session. Module level
 * on purpose: refetches, tab switches and remounts must not send another, and
 * a reload is a new session.
 */
const recorded = new Set<string>()

/** For tests only. */
export function resetRecordedProfileViews(): void {
  recorded.clear()
}

function actorKeyOf(state: ReturnType<typeof useAuthStore.getState>): string | null {
  if (!state.user) return null
  return state.actorType === "organization" && state.actorId
    ? `o:${state.actorId}`
    : `u:${state.user.id}`
}

/**
 * Record that the active actor opened `username`'s profile: once per actor
 * and username per page session, fire and forget. No retry, every failure
 * swallowed, nothing on screen, and nothing waits for it.
 *
 * Sent as the ACTIVE actor (the axios default), so a club looking at a player
 * from the org admin records as the club. The caller decides `enabled`: the
 * profile loaded, not your own, not the logged-out view, not blocked.
 */
export function useRecordProfileView(username: string | null | undefined, enabled: boolean) {
  const actorKey = useAuthStore(actorKeyOf)

  useEffect(() => {
    if (!enabled || !username || !actorKey) return
    const key = `${actorKey}|${username.toLowerCase()}`
    if (recorded.has(key)) return
    recorded.add(key)
    recordProfileViewApi(username).catch(() => {
      // Quiet by design: a view that wasn't recorded is nobody's problem.
    })
  }, [actorKey, enabled, username])
}

// ── Reads ─────────────────────────────────────────────────────

/** The entry on your own profile. Never asked while acting as an org. */
export function useProfileViewSummary(enabled = true) {
  const personId = usePersonId()
  return useQuery({
    queryKey: profileViewKeys.summary(personId ?? ""),
    queryFn: getProfileViewSummaryApi,
    enabled: enabled && !!personId,
    staleTime: 60_000,
    retry: false,
  })
}

/**
 * The window's numbers (first page) and who, paged on `next_cursor`. A locked
 * answer has no rows and no cursor, so it never pages.
 */
export function useProfileViewsList(days: ProfileViewWindow, enabled = true) {
  const personId = usePersonId()
  return useInfiniteQuery<ProfileViewsFirstPage | ProfileViewsPage, Error>({
    queryKey: profileViewKeys.list(personId ?? "", days),
    queryFn: ({ pageParam }) => getProfileViewsApi(days, pageParam as string | null),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    enabled: enabled && !!personId,
    staleTime: 60_000,
  })
}

// ── Browse privately ──────────────────────────────────────────

export function useProfileViewSettings(enabled = true) {
  const personId = usePersonId()
  return useQuery({
    queryKey: profileViewKeys.settings(personId ?? ""),
    queryFn: getProfileViewSettingsApi,
    enabled: enabled && !!personId,
    staleTime: 5 * 60_000,
  })
}

/**
 * The private-browsing switch, optimistic: it moves at once, and a refusal
 * puts it back and says so. Used by the Profile views page and Settings →
 * Privacy, so both always agree.
 */
export function useSetPrivateBrowsing() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const personId = usePersonId()
  const key = profileViewKeys.settings(personId ?? "")

  return useMutation({
    mutationFn: (next: boolean) => setPrivateBrowsingApi(next),

    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<ProfileViewSettings>(key)
      queryClient.setQueryData<ProfileViewSettings>(key, { private_browsing: next })
      return { previous }
    },

    onError: (_error, next, context) => {
      queryClient.setQueryData<ProfileViewSettings>(
        key,
        context?.previous ?? { private_browsing: !next }
      )
      toast.show({
        title: "Couldn't change private browsing",
        message: "Check your connection and try again.",
        variant: "error",
      })
    },

    onSuccess: (data) => {
      queryClient.setQueryData<ProfileViewSettings>(key, data)
    },
  })
}
