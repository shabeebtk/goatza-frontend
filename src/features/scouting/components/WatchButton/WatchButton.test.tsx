// @vitest-environment jsdom
/**
 * The Watch button: Free adds to the default list with a toast; Watching on
 * Free offers removal and asks first; Pro opens the lists with a check each.
 * (When it shows at all is `canShowWatch`, pinned in scouting.test.ts.)
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

import { ok, proOverview, scoutEntry, scoutOverview } from "../../testing"
import type { PlayerOnList, ScoutingOverview, WatchlistEntry } from "../../types"
import WatchButton from "./WatchButton"

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn(), toast: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { get: mocks.get, post: mocks.post, patch: vi.fn() } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), back: vi.fn() }),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))

const ON_DEFAULT: PlayerOnList = { list_id: "list-default", list_name: "My watchlist", entry_id: "entry-1" }

function route(
  overview: ScoutingOverview,
  onLists: PlayerOnList[],
  listEntries: WatchlistEntry[] = []
) {
  mocks.get.mockImplementation((url: string) => {
    if (url === "/scouting/overview") return Promise.resolve(ok(overview))
    if (url === "/scouting/players/asha") return Promise.resolve(ok({ on_lists: onLists }))
    if (url.endsWith("/entries")) return Promise.resolve(ok({ results: listEntries, next_cursor: null }))
    return Promise.reject(new Error(`unexpected GET ${url}`))
  })
}

function renderButton() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WatchButton username="asha" playerName="Asha" />
    </QueryClientProvider>
  )
}

const watchButton = async (name: string) => {
  const button = await screen.findByRole("button", { name })
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
  return button
}

beforeEach(() => {
  for (const mock of [mocks.get, mocks.post, mocks.push, mocks.toast]) mock.mockReset()
  useAuthStore.setState({ user: { id: "u1", role: "scout" } as never, actorType: "user", actorId: null })
})

afterEach(cleanup)

describe("WatchButton on Free", () => {
  it("adds to the default list with a toast whose Open goes to the workspace", async () => {
    route(scoutOverview(), [])
    mocks.post.mockResolvedValue(ok(scoutEntry({ id: "entry-9", list_id: "list-default" }), 201))
    renderButton()

    fireEvent.click(await watchButton("Watch Asha"))

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/scouting/entries", { username: "asha" }, { actor: { type: "user" } })
    )
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Added to My watchlist" }))
    )
    const toast = mocks.toast.mock.calls[0][0]
    toast.action.onClick()
    expect(mocks.push).toHaveBeenCalledWith("/scouting?list=list-default")
  })

  it("says nothing of its own when the plan refuses (the upgrade sheet speaks)", async () => {
    route(scoutOverview(), [])
    mocks.post.mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { success: false, message: "Your plan includes 25 players.", data: { code: "plan_limit" } } },
    })
    renderButton()

    fireEvent.click(await watchButton("Watch Asha"))
    await waitFor(() => expect(mocks.post).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it("reads Watching once on a list, and removing asks first", async () => {
    route(scoutOverview(), [ON_DEFAULT])
    mocks.post.mockResolvedValue(ok({ id: "entry-1", removed: true }))
    renderButton()

    const button = await watchButton("Watching Asha")
    expect(button.textContent).toContain("Watching")
    fireEvent.click(button)

    const sheet = await screen.findByRole("dialog", { name: "Asha" })
    fireEvent.click(within(sheet).getByRole("button", { name: "Remove from watchlist" }))

    const confirm = await screen.findByRole("button", { name: "Remove" })
    expect(mocks.post).not.toHaveBeenCalled()
    fireEvent.click(confirm)
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/scouting/entries/entry-1/remove", null, { actor: { type: "user" } })
    )
  })
})

describe("WatchButton on Pro", () => {
  it("lists the lists with a check each; checking adds to that list", async () => {
    route(proOverview(), [ON_DEFAULT])
    mocks.post.mockResolvedValue(ok(scoutEntry({ id: "entry-2", list_id: "list-u17" }), 201))
    renderButton()

    fireEvent.click(await watchButton("Watching Asha"))
    const sheet = await screen.findByRole("dialog", { name: "Watch Asha" })
    expect(within(sheet).getByRole("checkbox", { name: "My watchlist" }).getAttribute("aria-checked")).toBe("true")
    const u17 = within(sheet).getByRole("checkbox", { name: "U17 strikers" })
    expect(u17.getAttribute("aria-checked")).toBe("false")

    fireEvent.click(u17)
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        "/scouting/entries",
        { username: "asha", list_id: "list-u17" },
        { actor: { type: "user" } }
      )
    )
  })

  it("unchecking an entry with nothing on it removes at once", async () => {
    route(proOverview(), [ON_DEFAULT], [scoutEntry({ id: "entry-1" })])
    mocks.post.mockResolvedValue(ok({ id: "entry-1", removed: true }))
    renderButton()

    fireEvent.click(await watchButton("Watching Asha"))
    const sheet = await screen.findByRole("dialog", { name: "Watch Asha" })
    fireEvent.click(within(sheet).getByRole("checkbox", { name: "My watchlist" }))

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith("/scouting/entries/entry-1/remove", null, { actor: { type: "user" } })
    )
    expect(mocks.get).toHaveBeenCalledWith("/scouting/lists/list-default/entries", {
      actor: { type: "user" },
      params: { q: "asha" },
    })
  })

  it("unchecking an entry with a note asks first", async () => {
    route(proOverview(), [ON_DEFAULT], [scoutEntry({ id: "entry-1", note: "Great first touch" })])
    renderButton()

    fireEvent.click(await watchButton("Watching Asha"))
    const sheet = await screen.findByRole("dialog", { name: "Watch Asha" })
    fireEvent.click(within(sheet).getByRole("checkbox", { name: "My watchlist" }))

    expect(await screen.findByText(/They come off My watchlist/)).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
  })
})
