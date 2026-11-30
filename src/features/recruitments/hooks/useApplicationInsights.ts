"use client"

import { useQuery } from "@tanstack/react-query"

import { getApplicationInsightsApi } from "../services/applicationInsights.api"

export const applicationInsightsKeys = {
  detail: (applicationId: string) =>
    ["recruitments", "application-insights", applicationId] as const,
}

/** Asked only when the sheet is open, i.e. never on the locked path. */
export function useApplicationInsights(applicationId: string, enabled: boolean) {
  return useQuery({
    queryKey: applicationInsightsKeys.detail(applicationId),
    queryFn: () => getApplicationInsightsApi(applicationId),
    enabled,
    staleTime: 60_000,
  })
}
