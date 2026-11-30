// @vitest-environment jsdom
/**
 * The entry sheet: stars that toggle, the tag rules, the note counter, the
 * optimistic save and its rollback, and the read-only Free view.
 */

import { QueryClient, QueryClientProvider, type InfiniteData } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { useAuthStore } from "@/store/auth.store"

import { scoutingKeys } from "../../hooks/useScouting"
import { scoutEntry, scoutOverview } from "../../testing"
import { DEFAULT_FILTERS, NOTE_MAX, type EntriesPage, type WatchlistEntry } from "../../types"
import EntrySheet, { PRO_FIELDS_LINE, entryChanges } from "./EntrySheet"

const mocks = vi.hoisted(() => ({ patch: vi.fn(), toast: vi.fn() }))

vi.mock("@/core/api/axios", () => ({ default: { patch: mocks.patch, get: vi.fn(), post: vi.fn() } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))
vi.mock("@/shared/utils/settleViewport", () => ({ settleViewport: () => Promise.resolve() }))
vi.mock("@/features/plans/hooks/usePlans", () => ({ useEntitlements: () => ({ data: undefined }) }))

const ENTRY = scoutEntry({ rating: null, tags: ["Pacy"], note: "Quick feet" })
const KEY = scoutingKeys.entries("u1", ENTRY.list_id, DEFAULT_FILTERS)

let client: QueryClient

function seed(entry: WatchlistEntry = ENTRY) {
  client.setQueryData<InfiniteData<EntriesPage>>(KEY, {
    pages: [{ results: [entry], next_cursor: null }],
    pageParams: [null],
  })
}

const cached = () => client.getQueryData<InfiniteData<EntriesPage>>(KEY)?.pages[0].results[0]

function renderSheet(pro: boolean, entry: WatchlistEntry = ENTRY, onClose = vi.fn()) {
  render(
    <QueryClientProvider client={client}>
      <EntrySheet
        entry={entry}
        pro={pro}
        stages={scoutOverview().stages}
        tagSuggestions={["Pacy", "Left foot", "Leader"]}
        profileHref="/profile/x"
        onClose={onClose}
        onRemove={vi.fn()}
      />
    </QueryClientProvider>
  )
  return { onClose }
}

const tagInput = () => screen.getByLabelText("Add a tag") as HTMLInputElement

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mocks.patch.mockReset()
  mocks.toast.mockReset()
  useUpgradeSheetStore.setState({ payload: null })
  useAuthStore.setState({ user: { id: "u1", role: "scout" } as never, actorType: "user", actorId: null })
})

afterEach(cleanup)

describe("EntrySheet on Pro", () => {
  it("toggles a star: tap to set, tap the same star to clear", () => {
    renderSheet(true)
    const third = screen.getByRole("button", { name: "3 of 5" })
    fireEvent.click(third)
    expect(screen.getByRole("button", { name: "3 of 5, tap to clear" }).getAttribute("aria-pressed")).toBe("true")
    fireEvent.click(screen.getByRole("button", { name: "3 of 5, tap to clear" }))
    expect(screen.getByRole("button", { name: "3 of 5" }).getAttribute("aria-pressed")).toBe("false")
  })

  it("adds tags on Enter and comma, trimmed, without case-insensitive repeats", () => {
    renderSheet(true)
    fireEvent.change(tagInput(), { target: { value: "  Strong  " } })
    fireEvent.keyDown(tagInput(), { key: "Enter" })
    fireEvent.change(tagInput(), { target: { value: "pacy," } })
    expect(screen.getByText("Strong")).toBeTruthy()
    // "pacy" is "Pacy" already: one chip, first spelling kept.
    expect(screen.getAllByRole("button", { name: /Remove tag Pacy/ })).toHaveLength(1)
    expect(screen.queryByRole("button", { name: "Remove tag pacy" })).toBeNull()
  })

  it("refuses a tag over 24 characters and a sixth tag", () => {
    renderSheet(true)
    fireEvent.change(tagInput(), { target: { value: "x".repeat(25) } })
    fireEvent.keyDown(tagInput(), { key: "Enter" })
    expect(screen.getByRole("alert").textContent).toMatch(/24/)

    for (const tag of ["b", "c", "d", "e"]) {
      fireEvent.change(tagInput(), { target: { value: tag } })
      fireEvent.keyDown(tagInput(), { key: "Enter" })
    }
    fireEvent.change(tagInput(), { target: { value: "f" } })
    fireEvent.keyDown(tagInput(), { key: "Enter" })
    expect(screen.getByRole("alert").textContent).toMatch(/up to 5/)
    expect(screen.queryByText("f")).toBeNull()
  })

  it("offers the owner's own tags as suggestions", () => {
    renderSheet(true)
    fireEvent.click(screen.getByRole("button", { name: "+ Leader" }))
    expect(screen.getByRole("button", { name: "Remove tag Leader" })).toBeTruthy()
  })

  it("counts the note against the server's limit", () => {
    renderSheet(true)
    expect(screen.getByText(`10 / ${NOTE_MAX}`)).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Good engine" } })
    expect(screen.getByText(`11 / ${NOTE_MAX}`)).toBeTruthy()
    expect((screen.getByLabelText("Note") as HTMLTextAreaElement).maxLength).toBe(NOTE_MAX)
  })

  it("saves optimistically and closes, then rolls back with a toast when refused", async () => {
    seed()
    let reject: (err: unknown) => void = () => {}
    mocks.patch.mockReturnValue(new Promise((_resolve, fail) => (reject = fail)))
    const { onClose } = renderSheet(true)

    fireEvent.click(screen.getByRole("button", { name: "4 of 5" }))
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    // The optimistic patch lands before the request goes.
    await waitFor(() => expect(cached()?.rating).toBe(4))
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith(
        `/scouting/entries/${ENTRY.id}`,
        { rating: 4 },
        { actor: { type: "user" } }
      )
    )
    expect(onClose).toHaveBeenCalled()

    reject(new Error("offline"))
    await waitFor(() => expect(cached()?.rating).toBeNull())
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error", message: expect.stringMatching(/undone/) })
    )
  })

  it("sends only what changed", () => {
    expect(entryChanges(ENTRY, { rating: null, stage: "watching", tags: ["Pacy"], note: "Quick feet " })).toEqual({})
    expect(
      entryChanges(ENTRY, { rating: 2, stage: "trial", tags: ["Pacy", "Fast"], note: "x" })
    ).toEqual({ rating: 2, stage: "trial", tags: ["Pacy", "Fast"], note: "x" })
  })
})

describe("EntrySheet on Free", () => {
  it("shows what is stored, read-only, under one line pointing at Pro", () => {
    renderSheet(false, scoutEntry({ rating: 3, stage: "trial", tags: ["Pacy"], note: "Quick feet" }))

    expect(screen.getByText(PRO_FIELDS_LINE)).toBeTruthy()
    expect(screen.getByRole("img", { name: "Rated 3 of 5" })).toBeTruthy()
    expect(screen.getByText("Trial")).toBeTruthy()
    expect(screen.getByText("Pacy")).toBeTruthy()
    expect(screen.getByText("Quick feet")).toBeTruthy()

    expect(screen.queryByLabelText("Add a tag")).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy()
  })

  it("See Pro opens the upgrade sheet for scout tools", () => {
    renderSheet(false)
    fireEvent.click(screen.getByRole("button", { name: "See Pro" }))
    expect(useUpgradeSheetStore.getState().payload?.feature).toBe("person.scout_tools")
  })
})
