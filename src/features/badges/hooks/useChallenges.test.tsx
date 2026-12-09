// @vitest-environment jsdom
/**
 * The challenge hooks. What this pins: join and leave invalidate exactly what
 * they move (the list, that challenge, the training home, badges me) and put
 * the answer into the challenge's cache; an inline join that completed it
 * toasts the badge and marks it seen, while `announce: false` leaves that to
 * the screen; a refusal toasts the server's sentence.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { completedView, joinedView, kickoffNewBadge } from "../__fixtures__/challenges"
import { badgesKeys } from "./badgesKeys"
import { useJoinChallenge, useLeaveChallenge } from "./useChallenges"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post } }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))

const ok = (data: unknown) => ({ data: { data } })
const WRITE = { actor: { type: "user" }, timeout: 30_000 }

let client: QueryClient

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>

const invalidatedKeys = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.map((call) => JSON.stringify((call[0] as { queryKey: unknown }).queryKey))

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.toast.mockReset()
})

afterEach(cleanup)

describe("useJoinChallenge", () => {
    it("invalidates the list, the challenge, the training home and badges me, and caches the answer", async () => {
        mocks.post.mockResolvedValue(ok({ challenge: joinedView(), new_badges: [] }))
        const spy = vi.spyOn(client, "invalidateQueries")
        const { result } = renderHook(() => useJoinChallenge(), { wrapper })

        await act(async () => {
            await result.current.mutateAsync("january-kickoff")
        })

        await waitFor(() => expect(spy).toHaveBeenCalledTimes(4))
        expect(invalidatedKeys(spy)).toEqual([
            JSON.stringify(badgesKeys.challenges()),
            JSON.stringify(badgesKeys.challenge("january-kickoff")),
            JSON.stringify(["training", "home"]),
            JSON.stringify(badgesKeys.me()),
        ])
        expect(client.getQueryData(badgesKeys.challenge("january-kickoff"))).toMatchObject({ joined: true, value: 6 })
        expect(mocks.toast).not.toHaveBeenCalled()
    })

    it("a join that completed it toasts the badge and marks it seen", async () => {
        mocks.post.mockImplementation((url: string) =>
            url.endsWith("/join")
                ? Promise.resolve(ok({ challenge: completedView(), new_badges: [kickoffNewBadge] }))
                : Promise.resolve(ok({ seen: 1 })),
        )
        const { result } = renderHook(() => useJoinChallenge(), { wrapper })

        await act(async () => {
            await result.current.mutateAsync("january-kickoff")
        })

        expect(mocks.toast).toHaveBeenCalledWith({
            title: "Badge earned: January Kickoff · Gold",
            message: "Challenge complete: January Kickoff",
            variant: "success",
        })
        await waitFor(() =>
            expect(mocks.post).toHaveBeenCalledWith("/badges/seen", { keys: ["challenge_january-kickoff"] }, WRITE),
        )
    })

    it("announce: false leaves the badge to the screen", async () => {
        mocks.post.mockResolvedValue(ok({ challenge: completedView(), new_badges: [kickoffNewBadge] }))
        const { result } = renderHook(() => useJoinChallenge({ announce: false }), { wrapper })

        await act(async () => {
            await result.current.mutateAsync("january-kickoff")
        })

        expect(mocks.toast).not.toHaveBeenCalled()
        expect(mocks.post).toHaveBeenCalledTimes(1)
    })

    it("a refusal toasts the server's sentence and still reads everything again", async () => {
        mocks.post.mockRejectedValue({ response: { status: 404, data: { message: "This challenge isn't available." } } })
        const spy = vi.spyOn(client, "invalidateQueries")
        const { result } = renderHook(() => useJoinChallenge(), { wrapper })

        await act(async () => {
            await result.current.mutateAsync("gone").catch(() => undefined)
        })

        expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't join", variant: "error" }))
        await waitFor(() => expect(spy).toHaveBeenCalledTimes(4))
    })
})

describe("useLeaveChallenge", () => {
    it("invalidates the same four reads and caches the answer", async () => {
        mocks.post.mockResolvedValue(ok({ challenge: { ...joinedView(), joined: false, joined_at: null, value: null } }))
        const spy = vi.spyOn(client, "invalidateQueries")
        const { result } = renderHook(() => useLeaveChallenge(), { wrapper })

        await act(async () => {
            await result.current.mutateAsync("january-kickoff")
        })

        expect(mocks.post).toHaveBeenCalledWith("/badges/challenges/january-kickoff/leave", {}, WRITE)
        await waitFor(() => expect(spy).toHaveBeenCalledTimes(4))
        expect(client.getQueryData(badgesKeys.challenge("january-kickoff"))).toMatchObject({ joined: false })
    })
})
