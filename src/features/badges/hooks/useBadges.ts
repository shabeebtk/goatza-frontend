"use client"

/**
 * React Query bindings for badges.
 *
 * Keys live in ./badgesKeys (re-exported here). Every call is made as the
 * person (see badges.api.ts).
 *
 * What moves the numbers: a saved, edited or deleted session (training's
 * `invalidateAfterSessionWrite` invalidates `me` and the profile reads) and a
 * match (the server evaluates the streak badge after it). Nothing here earns a
 * badge; the server does.
 *
 * The profile switch is optimistic like training's settings: the caches move
 * at once, a refusal puts them back and toasts here.
 */

import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { getApiErrorMessage } from "@/core/api/getApiErrorMessage"

import {
    fetchBadgeSettingsApi,
    fetchMyBadgesApi,
    fetchUserBadgesApi,
    markBadgesSeenApi,
    updateBadgeSettingsApi,
} from "../services/badges.api"
import type { BadgeSettings, MyBadges, UserBadges } from "../types"
import { badgesKeys } from "./badgesKeys"

export { badgesKeys }

const SETTINGS_STALE_MS = 60_000
const PROFILE_STALE_MS = 60_000
const SETTINGS_MUTATION_KEY = ["badges", "settings", "update"] as const

type Enabled = { enabled?: boolean }

export const useMyBadges = (options: Enabled = {}) =>
    useQuery({
        queryKey: badgesKeys.me(),
        queryFn: fetchMyBadgesApi,
        enabled: options.enabled ?? true,
    })

export const useBadgeSettings = (options: Enabled = {}) =>
    useQuery({
        queryKey: badgesKeys.settings(),
        queryFn: fetchBadgeSettingsApi,
        staleTime: SETTINGS_STALE_MS,
        enabled: options.enabled ?? true,
    })

/** Somebody's earned badges for their profile; null = nothing to show (the one 404). */
export const useUserBadges = (username: string | null | undefined, options: Enabled = {}) =>
    useQuery({
        queryKey: badgesKeys.user(username ?? ""),
        queryFn: () => fetchUserBadgesApi(username as string),
        staleTime: PROFILE_STALE_MS,
        enabled: Boolean(username) && (options.enabled ?? true),
    })

/**
 * Stamp celebrations as shown: `keys`, or every unseen badge. Then `me` is
 * read again. A screen that is showing a "New" tag keeps the keys it showed
 * for the visit itself (BadgesPage), so the refetch doesn't take the tag away
 * mid-visit. A failure is silent: the worst case is one more celebration.
 */
export const useMarkBadgesSeen = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (keys?: string[]) => markBadgesSeenApi(keys),
        onSettled: () => {
            qc.invalidateQueries({ queryKey: badgesKeys.me() })
        },
    })
}

type Snapshot = {
    settings: BadgeSettings | undefined
    me: MyBadges | undefined
    users: [QueryKey, UserBadges | null | undefined][]
}

/**
 * The profile switch. Optimistic: the settings, `me` and the owner's own
 * profile read (`shown`) move at once; a refusal puts them back and toasts.
 * Afterwards `me` and the profile reads are read again.
 */
export const useUpdateBadgeSettings = (options: { silent?: boolean } = {}) => {
    const qc = useQueryClient()
    const { show } = useToast()
    return useMutation({
        mutationKey: SETTINGS_MUTATION_KEY,
        mutationFn: (patch: BadgeSettings) => updateBadgeSettingsApi(patch),
        onMutate: async (patch): Promise<Snapshot> => {
            await Promise.all([
                qc.cancelQueries({ queryKey: badgesKeys.settings() }),
                qc.cancelQueries({ queryKey: badgesKeys.me() }),
                qc.cancelQueries({ queryKey: badgesKeys.users() }),
            ])
            const snapshot: Snapshot = {
                settings: qc.getQueryData<BadgeSettings>(badgesKeys.settings()),
                me: qc.getQueryData<MyBadges>(badgesKeys.me()),
                users: qc.getQueriesData<UserBadges | null>({ queryKey: badgesKeys.users() }),
            }
            qc.setQueryData<BadgeSettings>(badgesKeys.settings(), { ...snapshot.settings, ...patch })
            if (snapshot.me) qc.setQueryData<MyBadges>(badgesKeys.me(), { ...snapshot.me, ...patch })
            // Only the owner's own read carries a real `shown`.
            qc.setQueriesData<UserBadges | null>({ queryKey: badgesKeys.users() }, (old) =>
                old && old.is_owner ? { ...old, shown: patch.show_on_profile } : old,
            )
            return snapshot
        },
        onError: (error, _patch, context) => {
            // Several taps can be in flight. Only the last one standing may put
            // the snapshot back; otherwise it would undo the others, so the
            // server's copy is read instead (onSettled).
            if (qc.isMutating({ mutationKey: SETTINGS_MUTATION_KEY }) <= 1 && context) {
                if (context.settings) qc.setQueryData(badgesKeys.settings(), context.settings)
                else qc.removeQueries({ queryKey: badgesKeys.settings(), exact: true })
                if (context.me) qc.setQueryData(badgesKeys.me(), context.me)
                for (const [key, data] of context.users) qc.setQueryData(key, data)
            } else {
                qc.invalidateQueries({ queryKey: badgesKeys.settings() })
            }
            if (!options.silent) {
                show({
                    title: "Couldn't save that",
                    message: getApiErrorMessage(error, "Your change wasn't saved. Try again."),
                    variant: "error",
                })
            }
        },
        onSuccess: (settings) => {
            // An older answer must not overwrite a newer optimistic change.
            if (qc.isMutating({ mutationKey: SETTINGS_MUTATION_KEY }) <= 1) {
                qc.setQueryData(badgesKeys.settings(), settings)
            }
        },
        onSettled: () => {
            qc.invalidateQueries({ queryKey: badgesKeys.me() })
            qc.invalidateQueries({ queryKey: badgesKeys.users() })
        },
    })
}
