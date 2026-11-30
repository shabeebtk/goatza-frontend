import api from "@/core/api/axios"

import type {
  CompareItem,
  EntriesPage,
  EntryFilters,
  EntryPatch,
  PlayerOnList,
  ScoutReport,
  ScoutSort,
  ScoutingOverview,
  WatchlistEntry,
  WatchlistSummary,
} from "../types"

// Every scouting request is the PERSON's own, whoever is active: the server
// answers switch_to_personal to an org actor.
const asPerson = { actor: { type: "user" as const } }

export const getScoutingOverviewApi = async (): Promise<ScoutingOverview> => {
  const res = await api.get("/scouting/overview", asPerson)
  return res.data.data
}

// ── Lists (Pro) ───────────────────────────────────────────────

export const createWatchlistApi = async (name: string): Promise<WatchlistSummary> => {
  const res = await api.post("/scouting/lists", { name }, asPerson)
  return res.data.data
}

export const renameWatchlistApi = async (
  listId: string,
  name: string
): Promise<WatchlistSummary> => {
  const res = await api.patch(`/scouting/lists/${listId}`, { name }, asPerson)
  return res.data.data
}

export const deleteWatchlistApi = async (listId: string): Promise<void> => {
  await api.post(`/scouting/lists/${listId}/delete`, null, asPerson)
}

export const reorderWatchlistsApi = async (ids: string[]): Promise<WatchlistSummary[]> => {
  const res = await api.post("/scouting/lists/reorder", { ids }, asPerson)
  return res.data.data.lists
}

// ── Entries ───────────────────────────────────────────────────

/** The query a list is read with: only what is set. */
export function entryParams(
  filters: Partial<EntryFilters>,
  cursor?: string | null
): Record<string, string> {
  const params: Record<string, string> = {}
  if (filters.stage) params.stage = filters.stage
  if (filters.tag) params.tag = filters.tag
  if (filters.minRating) params.min_rating = String(filters.minRating)
  if (filters.q?.trim()) params.q = filters.q.trim()
  if (filters.sort && filters.sort !== "added") params.sort = filters.sort
  if (cursor) params.cursor = cursor
  return params
}

export const getWatchlistEntriesApi = async (
  listId: string,
  filters: Partial<EntryFilters>,
  cursor?: string | null
): Promise<EntriesPage> => {
  const res = await api.get(`/scouting/lists/${listId}/entries`, {
    ...asPerson,
    params: entryParams(filters, cursor),
  })
  return res.data.data
}

/** 201 a new entry, 200 the one already on that list. */
export const addWatchlistEntryApi = async (body: {
  username: string
  list_id?: string
}): Promise<{ entry: WatchlistEntry; created: boolean }> => {
  const res = await api.post("/scouting/entries", body, asPerson)
  return { entry: res.data.data, created: res.status === 201 }
}

export const updateWatchlistEntryApi = async (
  entryId: string,
  patch: EntryPatch
): Promise<WatchlistEntry> => {
  const res = await api.patch(`/scouting/entries/${entryId}`, patch, asPerson)
  return res.data.data
}

export const moveWatchlistEntryApi = async (
  entryId: string,
  listId: string
): Promise<WatchlistEntry> => {
  const res = await api.post(`/scouting/entries/${entryId}/move`, { list_id: listId }, asPerson)
  return res.data.data
}

export const removeWatchlistEntryApi = async (entryId: string): Promise<void> => {
  await api.post(`/scouting/entries/${entryId}/remove`, null, asPerson)
}

// ── The Watch button, compare, the report ─────────────────────

export const getPlayerListsApi = async (username: string): Promise<PlayerOnList[]> => {
  const res = await api.get(`/scouting/players/${encodeURIComponent(username)}`, asPerson)
  return res.data.data.on_lists
}

export const compareEntriesApi = async (entryIds: string[]): Promise<CompareItem[]> => {
  const res = await api.get("/scouting/compare", {
    ...asPerson,
    params: { entry_ids: entryIds.join(",") },
  })
  return res.data.data.results
}

export const getWatchlistReportApi = async (
  listId: string,
  sort: ScoutSort
): Promise<ScoutReport> => {
  const res = await api.get(`/scouting/lists/${listId}/report`, {
    ...asPerson,
    params: sort === "added" ? {} : { sort },
  })
  return res.data.data
}
