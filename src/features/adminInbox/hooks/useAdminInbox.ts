/**
 * The inbox's reads and writes. Every mutation invalidates every list
 * (`adminInboxKeys.lists()`); a delete also drops the row from the cached
 * lists at once, so the card goes the moment the server says so.
 *
 * A 404 is the server saying this page doesn't exist for this person, and the
 * page turns it into the app's not-found. QueryProvider's app-wide rule never
 * retries a 4xx, so that answer is final at once.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { deleteInboxItemApi, fetchInboxApi, updateInboxNoteApi } from "../services/adminInbox.api"
import type { InboxItem, InboxStatus } from "../types"
import { adminInboxKeys } from "./adminInboxKeys"

export const useInboxList = (status: InboxStatus) =>
    useQuery({
        queryKey: adminInboxKeys.list(status),
        queryFn: () => fetchInboxApi(status),
        staleTime: 15_000,
    })

export const useUpdateInboxNote = () => {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: ({ id, note }: { id: string; note: string }) => updateInboxNoteApi(id, note),
        onSuccess: (item) => {
            queryClient.setQueriesData<InboxItem[]>({ queryKey: adminInboxKeys.lists() }, (list) =>
                list?.map((row) => (row.id === item.id ? item : row))
            )
            void queryClient.invalidateQueries({ queryKey: adminInboxKeys.lists() })
        },
    })
}

export const useDeleteInboxItem = () => {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (id: string) => deleteInboxItemApi(id),
        onSuccess: (_answer, id) => {
            queryClient.setQueriesData<InboxItem[]>({ queryKey: adminInboxKeys.lists() }, (list) =>
                list?.filter((row) => row.id !== id)
            )
            void queryClient.invalidateQueries({ queryKey: adminInboxKeys.lists() })
        },
    })
}
