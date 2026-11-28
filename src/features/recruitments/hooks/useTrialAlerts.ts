"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useAuthStore } from "@/store/auth.store"

import {
  getTrialAlertSettingsApi,
  updateTrialAlertSettingsApi,
  type TrialAlertSettings,
  type TrialAlertSettingsPatch,
} from "../services/trialAlerts.api"

export const trialAlertKeys = {
  settings: (userId: string) => ["recruitments", "trial-alerts", userId] as const,
}

function errorCode(error: unknown): string | undefined {
  return (error as { response?: { data?: { data?: { code?: string } } } })?.response?.data
    ?.data?.code
}

/** A player acting as themselves. Never asked for anyone else. */
export function useTrialAlertSettings(enabled = true) {
  const userId = useAuthStore((s) => s.user?.id ?? "")
  return useQuery({
    queryKey: trialAlertKeys.settings(userId),
    queryFn: getTrialAlertSettingsApi,
    enabled: enabled && !!userId,
    staleTime: 60_000,
  })
}

/**
 * The switch and the radius, optimistic: the control moves at once, and a
 * refusal (an invalid_radius included) puts it back and says so.
 */
export function useUpdateTrialAlertSettings() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const userId = useAuthStore((s) => s.user?.id ?? "")
  const key = trialAlertKeys.settings(userId)

  return useMutation({
    mutationFn: (patch: TrialAlertSettingsPatch) => updateTrialAlertSettingsApi(patch),

    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<TrialAlertSettings>(key)
      if (previous) queryClient.setQueryData<TrialAlertSettings>(key, { ...previous, ...patch })
      return { previous }
    },

    onError: (error, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
      toast.show({
        title:
          errorCode(error) === "invalid_radius"
            ? "Pick one of the distances shown"
            : "Couldn't change your trial alerts",
        message: "Nothing was changed.",
        variant: "error",
      })
    },

    onSuccess: (data) => {
      queryClient.setQueryData<TrialAlertSettings>(key, data)
    },
  })
}
