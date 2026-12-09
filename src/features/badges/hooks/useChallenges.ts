"use client"

/**
 * React Query bindings for challenges (/badges/challenges).
 *
 * Joining or leaving moves four reads: the list, that challenge's page, the
 * training home's Challenge card and /badges/me (the Challenges group).
 * A session save moves the list too (training's `invalidateAfterSessionWrite`).
 *
 * A join can complete a challenge at once (the player was already past the
 * target), so its answer may carry `new_badges`. Inline joins (the list, the
 * home card) toast them and mark them seen here; the challenge's page shows
 * the BadgesEarnedCard instead, which marks them itself (`announce: false`).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { getApiErrorMessage } from "@/core/api/getApiErrorMessage"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { trainingKeys } from "@/features/training/hooks/trainingKeys"

import { badgeToastTitle } from "../badgeFormat"
import { getChallenge, joinChallenge, leaveChallenge, listChallenges } from "../services/badges.api"
import type { ChallengeJoined, ChallengeLeft } from "../types"
import { badgesKeys } from "./badgesKeys"
import { useMarkBadgesSeen } from "./useBadges"

type Enabled = { enabled?: boolean }

export const useChallenges = (options: Enabled = {}) =>
    useQuery({
        queryKey: badgesKeys.challenges(),
        queryFn: listChallenges,
        enabled: options.enabled ?? true,
    })

/** One challenge; null = not available to this player (the one 404). */
export const useChallenge = (slug: string | null | undefined, options: Enabled = {}) =>
    useQuery({
        queryKey: badgesKeys.challenge(slug ?? ""),
        queryFn: () => getChallenge(slug as string),
        enabled: Boolean(slug) && (options.enabled ?? true),
    })

/** Everything a join or a leave moves. */
const useInvalidateAfterChallengeWrite = () => {
    const qc = useQueryClient()
    return (slug: string) => {
        qc.invalidateQueries({ queryKey: badgesKeys.challenges() })
        qc.invalidateQueries({ queryKey: badgesKeys.challenge(slug) })
        qc.invalidateQueries({ queryKey: trainingKeys.home() })
        qc.invalidateQueries({ queryKey: badgesKeys.me() })
    }
}

/**
 * Join a challenge. `announce` (default true): a join that completed it at
 * once toasts the badge and marks it seen. Pass false where the screen shows
 * the BadgesEarnedCard itself.
 */
export const useJoinChallenge = (options: { announce?: boolean } = {}) => {
    const qc = useQueryClient()
    const { show } = useToast()
    const { mutate: markSeen } = useMarkBadgesSeen()
    const invalidate = useInvalidateAfterChallengeWrite()
    const announce = options.announce ?? true
    return useMutation({
        mutationFn: (slug: string) => joinChallenge(slug),
        onSuccess: (answer: ChallengeJoined, slug) => {
            qc.setQueryData(badgesKeys.challenge(slug), answer.challenge)
            if (announce && answer.new_badges.length > 0) {
                show({
                    title: badgeToastTitle(answer.new_badges),
                    message: `Challenge complete: ${answer.challenge.name}`,
                    variant: "success",
                })
                markSeen(answer.new_badges.map((badge) => badge.key))
            }
        },
        onError: (error) => {
            show({
                title: "Couldn't join",
                message: getApiErrorMessage(error, "You haven't joined yet. Try again."),
                variant: "error",
            })
        },
        onSettled: (_answer, _error, slug) => invalidate(slug),
    })
}

/** Leave a challenge (a completed one can't be left: the server refuses). */
export const useLeaveChallenge = () => {
    const qc = useQueryClient()
    const { show } = useToast()
    const invalidate = useInvalidateAfterChallengeWrite()
    return useMutation({
        mutationFn: (slug: string) => leaveChallenge(slug),
        onSuccess: (answer: ChallengeLeft, slug) => {
            qc.setQueryData(badgesKeys.challenge(slug), answer.challenge)
        },
        onError: (error) => {
            show({
                title: "Couldn't leave",
                message: getApiErrorMessage(error, "You're still in this challenge. Try again."),
                variant: "error",
            })
        },
        onSettled: (_answer, _error, slug) => invalidate(slug),
    })
}
