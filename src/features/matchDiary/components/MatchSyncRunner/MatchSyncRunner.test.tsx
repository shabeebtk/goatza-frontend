// @vitest-environment jsdom

/** When the queue is sent: on opening the app, and the moment the signal is back. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { useMatchOutboxStore } from "../../store/matchOutbox.store"
import { resetMatchOutboxSyncForTests } from "../../store/matchOutboxSync"
import { httpError, makeEntry, networkError } from "../../testing"
import { emptyMatchEntryForm } from "../../types"
import MatchSyncRunner from "./MatchSyncRunner"

const { create, show } = vi.hoisted(() => ({ create: vi.fn(), show: vi.fn() }))
vi.mock("../../services/matches.api", async (original) => ({
    ...(await original<typeof import("../../services/matches.api")>()),
    createMatchApi: create,
}))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show }) }))

const items = () => useMatchOutboxStore.getState().items

const start = () =>
    render(
        <QueryClientProvider client={new QueryClient()}>
            <MatchSyncRunner />
        </QueryClientProvider>
    )

beforeEach(() => {
    resetMatchOutboxSyncForTests()
    useAuthStore.setState({ user: { id: "user-1" } as never, isLoading: false })
    useMatchOutboxStore.setState({ items: [] })
    useMatchOutboxStore.getState().add({
        kind: "create",
        id: "ref-1",
        userId: "user-1",
        form: emptyMatchEntryForm({ sport: "sport-1", date: "2026-05-09" }),
        payload: { sport: "sport-1", date: "2026-05-09", client_ref: "ref-1" },
    })
    create.mockReset().mockResolvedValue(makeEntry())
    show.mockClear()
})
afterEach(cleanup)

it("sends what is waiting when the app opens", async () => {
    start()
    await waitFor(() => expect(items()).toEqual([]))
    expect(create).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ title: "Match sent" }))
})

it("sends it once when the phone comes back online", async () => {
    create.mockRejectedValueOnce(networkError())
    start()
    await waitFor(() => expect(items()[0]?.attempts).toBe(1))
    expect(show).not.toHaveBeenCalled()

    act(() => {
        window.dispatchEvent(new Event("online"))
        window.dispatchEvent(new Event("online"))
    })
    await waitFor(() => expect(items()).toEqual([]))
    await act(async () => {})
    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[1][0].client_ref).toBe("ref-1")
    expect(show).toHaveBeenCalledTimes(1)
})

it("leaves a refused one for the player, quietly", async () => {
    create.mockRejectedValueOnce(httpError(400, { message: "No" }))
    start()
    await waitFor(() => expect(items()[0]?.status).toBe("failed"))
    act(() => void window.dispatchEvent(new Event("online")))
    await act(async () => {})
    expect(create).toHaveBeenCalledTimes(1)
    expect(show).not.toHaveBeenCalled()
})

it("waits until it knows who is signed in", async () => {
    useAuthStore.setState({ isLoading: true })
    start()
    await act(async () => {})
    expect(create).not.toHaveBeenCalled()
})
