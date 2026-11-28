import api from "@/core/api/axios"

import type {
  ProfileViewSettings,
  ProfileViewSummary,
  ProfileViewWindow,
  ProfileViewsFirstPage,
  ProfileViewsPage,
} from "../types"

// The person's own reads and writes are made AS THE PERSON, whoever is active:
// the server answers switch_to_personal to an org actor. Only `record` is sent
// as the active actor, so a club looking at a player records as the club.
const asPerson = { actor: { type: "user" as const } }

/**
 * Tell the server the active actor opened `username`'s profile. Always 200
 * `{recorded}`; it never says why a view was not recorded.
 */
export const recordProfileViewApi = async (username: string): Promise<boolean> => {
  const res = await api.post("/profile-views/record", { username })
  return Boolean(res.data?.data?.recorded)
}

export const getProfileViewSummaryApi = async (): Promise<ProfileViewSummary> => {
  const res = await api.get("/profile-views/summary", asPerson)
  return res.data.data
}

/** The first page (no cursor) carries the window's numbers; later pages only rows. */
export const getProfileViewsApi = async (
  days: ProfileViewWindow,
  cursor?: string | null
): Promise<ProfileViewsFirstPage | ProfileViewsPage> => {
  const params: Record<string, string | number> = { days }
  if (cursor) params.cursor = cursor
  const res = await api.get("/profile-views", { ...asPerson, params })
  return res.data.data
}

export const getProfileViewSettingsApi = async (): Promise<ProfileViewSettings> => {
  const res = await api.get("/profile-views/settings", asPerson)
  return res.data.data
}

export const setPrivateBrowsingApi = async (
  privateBrowsing: boolean
): Promise<ProfileViewSettings> => {
  const res = await api.patch(
    "/profile-views/settings",
    { private_browsing: privateBrowsing },
    asPerson
  )
  return res.data.data
}
