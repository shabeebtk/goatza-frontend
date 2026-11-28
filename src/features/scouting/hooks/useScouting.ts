"use client"

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query"

import { useToast } from "@/shared/components/ui/Toast/Toast"
import { useAuthStore } from "@/store/auth.store"
import { isPlanError } from "@/features/plans/planErrors"

import { isScoutRole, scoutingErrorSentence } from "../scouting"
import {
  addWatchlistEntryApi,
  compareEntriesApi,
  createWatchlistApi,
  deleteWatchlistApi,
  getPlayerListsApi,
  getScoutingOverviewApi,
  getWatchlistEntriesApi,
  getWatchlistReportApi,
  moveWatchlistEntryApi,
  removeWatchlistEntryApi,
  renameWatchlistApi,
  reorderWatchlistsApi,
  updateWatchlistEntryApi,
} from "../services/scouting.api"
import type {
  EntriesPage,
  EntryFilters,
  EntryPatch,
  ScoutSort,
  ScoutingOverview,
  WatchlistEntry,
} from "../types"

/**
 * Everything under ["scouting", userId]: the person's own lists. Keyed by the
 * person, so two people on one phone never share an answer.
 */
export const scoutingKeys = {
  all: (userId: string) => ["scouting", userId] as const,
  overview: (userId: string) => ["scouting", userId, "overview"] as const,
  /** Every filtered read of one list (a prefix). */
  list: (userId: string, listId: string) => ["scouting", userId, "entries", listId] as const,
  entries: (userId: string, listId: string, filters: EntryFilters) =>
    ["scouting", userId, "entries", listId, filters] as const,
  player: (userId: string, username: string) =>
    ["scouting", userId, "player", username.toLowerCase()] as const,
  compare: (userId: string, ids: string[]) => ["scouting", userId, "compare", ids.join(",")] as const,
  report: (userId: string, listId: string, sort: ScoutSort) =>
    ["scouting", userId, "report", listId, sort] as const,
}

/** The coach or scout acting as themselves; null for anyone else. */
export function useScoutId(): string | null {
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const role = useAuthStore((s) => s.user?.role)
  const actorType = useAuthStore((s) => s.actorType)
  return actorType === "user" && isScoutRole(role) ? userId : null
}

// ── Reads ─────────────────────────────────────────────────────

export function useScoutingOverview(enabled = true) {
  const scoutId = useScoutId()
  return useQuery({
    queryKey: scoutingKeys.overview(scoutId ?? ""),
    queryFn: getScoutingOverviewApi,
    enabled: enabled && !!scoutId,
    staleTime: 30_000,
  })
}

export function useWatchlistEntries(listId: string | null, filters: EntryFilters) {
  const scoutId = useScoutId()
  return useInfiniteQuery<EntriesPage, Error>({
    queryKey: scoutingKeys.entries(scoutId ?? "", listId ?? "", filters),
    queryFn: ({ pageParam }) =>
      getWatchlistEntriesApi(listId as string, filters, pageParam as string | null),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    enabled: !!scoutId && !!listId,
    staleTime: 30_000,
  })
}

export function usePlayerLists(username: string, enabled = true) {
  const scoutId = useScoutId()
  return useQuery({
    queryKey: scoutingKeys.player(scoutId ?? "", username),
    queryFn: () => getPlayerListsApi(username),
    enabled: enabled && !!scoutId && !!username,
    staleTime: 30_000,
    retry: false,
  })
}

export function useCompare(ids: string[]) {
  const scoutId = useScoutId()
  return useQuery({
    queryKey: scoutingKeys.compare(scoutId ?? "", ids),
    queryFn: () => compareEntriesApi(ids),
    enabled: !!scoutId && ids.length >= 2 && ids.length <= 3,
    retry: false,
  })
}

export function useWatchlistReport(listId: string, sort: ScoutSort) {
  const scoutId = useScoutId()
  return useQuery({
    queryKey: scoutingKeys.report(scoutId ?? "", listId, sort),
    queryFn: () => getWatchlistReportApi(listId, sort),
    enabled: !!scoutId && !!listId,
    retry: false,
  })
}

// ── Writes ────────────────────────────────────────────────────

/** Every write moves the overview's counts and the lists it touched. */
function refresh(queryClient: QueryClient, scoutId: string, listIds: (string | null | undefined)[]) {
  void queryClient.invalidateQueries({ queryKey: scoutingKeys.overview(scoutId) })
  for (const listId of new Set(listIds)) {
    if (listId) void queryClient.invalidateQueries({ queryKey: scoutingKeys.list(scoutId, listId) })
  }
  void queryClient.invalidateQueries({ queryKey: ["scouting", scoutId, "player"] })
}

/** Toast a refusal unless the upgrade sheet already speaks for it. */
function useRefusalToast() {
  const toast = useToast()
  return (err: unknown, title = "Couldn't save") => {
    if (isPlanError(err)) return
    toast.show({ title, message: scoutingErrorSentence(err), variant: "error" })
  }
}

export function useCreateWatchlist() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  const refuse = useRefusalToast()
  return useMutation({
    mutationFn: (name: string) => createWatchlistApi(name),
    onSuccess: () => refresh(queryClient, scoutId, []),
    onError: (err) => refuse(err, "Couldn't create the list"),
  })
}

export function useRenameWatchlist() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  const refuse = useRefusalToast()
  return useMutation({
    mutationFn: ({ listId, name }: { listId: string; name: string }) =>
      renameWatchlistApi(listId, name),
    onSuccess: (_list, { listId }) => refresh(queryClient, scoutId, [listId]),
    onError: (err) => refuse(err, "Couldn't rename the list"),
  })
}

export function useDeleteWatchlist() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  const refuse = useRefusalToast()
  return useMutation({
    mutationFn: (listId: string) => deleteWatchlistApi(listId),
    onSuccess: (_void, listId) => {
      queryClient.removeQueries({ queryKey: scoutingKeys.list(scoutId, listId) })
      refresh(queryClient, scoutId, [])
    },
    onError: (err) => refuse(err, "Couldn't delete the list"),
  })
}

/** Optimistic: the chips move at once, a refusal puts them back. */
export function useReorderWatchlists() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  const refuse = useRefusalToast()
  const key = scoutingKeys.overview(scoutId)

  return useMutation({
    mutationFn: (ids: string[]) => reorderWatchlistsApi(ids),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<ScoutingOverview>(key)
      if (previous) {
        const byId = new Map(previous.lists.map((list) => [list.id, list]))
        const lists = ids
          .map((id, order) => {
            const list = byId.get(id)
            return list ? { ...list, order } : null
          })
          .filter((list): list is NonNullable<typeof list> => list !== null)
        queryClient.setQueryData<ScoutingOverview>(key, { ...previous, lists })
      }
      return { previous }
    },
    onError: (err, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
      refuse(err, "Couldn't reorder your lists")
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  })
}

export function useAddWatchlistEntry() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  return useMutation({
    mutationFn: (body: { username: string; list_id?: string }) => addWatchlistEntryApi(body),
    onSuccess: ({ entry }) => refresh(queryClient, scoutId, [entry.list_id]),
  })
}

export function useRemoveWatchlistEntry() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  return useMutation({
    mutationFn: ({ entryId }: { entryId: string; listId: string }) =>
      removeWatchlistEntryApi(entryId),
    onSuccess: (_void, { entryId, listId }) => {
      removeFromPages(queryClient, scoutingKeys.list(scoutId, listId), entryId)
      refresh(queryClient, scoutId, [listId])
    },
  })
}

export function useMoveWatchlistEntry() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  const refuse = useRefusalToast()
  return useMutation({
    mutationFn: ({ entryId, toListId }: { entryId: string; fromListId: string; toListId: string }) =>
      moveWatchlistEntryApi(entryId, toListId),
    onSuccess: (_entry, { entryId, fromListId, toListId }) => {
      removeFromPages(queryClient, scoutingKeys.list(scoutId, fromListId), entryId)
      refresh(queryClient, scoutId, [fromListId, toListId])
    },
    onError: (err) => refuse(err, "Couldn't move this player"),
  })
}

type EntryPages = InfiniteData<EntriesPage>

function removeFromPages(queryClient: QueryClient, prefix: readonly unknown[], entryId: string) {
  queryClient.setQueriesData<EntryPages>({ queryKey: prefix }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            results: page.results.filter((entry) => entry.id !== entryId),
          })),
        }
      : data
  )
}

function patchInPages(
  queryClient: QueryClient,
  prefix: readonly unknown[],
  entryId: string,
  patch: Partial<WatchlistEntry>
) {
  queryClient.setQueriesData<EntryPages>({ queryKey: prefix }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            results: page.results.map((entry) =>
              entry.id === entryId ? { ...entry, ...patch } : entry
            ),
          })),
        }
      : data
  )
}

/**
 * An edit, optimistic: every cached page of the list shows it at once; a
 * refusal puts every page back and says so.
 */
export function useUpdateWatchlistEntry() {
  const queryClient = useQueryClient()
  const scoutId = useScoutId() ?? ""
  const toast = useToast()

  return useMutation({
    mutationFn: ({ entryId, patch }: { entryId: string; listId: string; patch: EntryPatch }) =>
      updateWatchlistEntryApi(entryId, patch),

    onMutate: async ({ entryId, listId, patch }) => {
      const prefix = scoutingKeys.list(scoutId, listId)
      await queryClient.cancelQueries({ queryKey: prefix })
      const snapshots = queryClient.getQueriesData<EntryPages>({ queryKey: prefix })
      patchInPages(queryClient, prefix, entryId, patch)
      return { snapshots }
    },

    onError: (err, _vars, context) => {
      for (const [key, data] of context?.snapshots ?? []) {
        queryClient.setQueryData(key, data)
      }
      if (isPlanError(err)) return
      toast.show({
        title: "Couldn't save",
        message: `${scoutingErrorSentence(err)} Your changes were undone.`,
        variant: "error",
      })
    },

    onSuccess: (entry, { listId }) => {
      patchInPages(queryClient, scoutingKeys.list(scoutId, listId), entry.id, entry)
    },

    onSettled: (_entry, _err, { listId }) => refresh(queryClient, scoutId, [listId]),
  })
}
