// @vitest-environment jsdom
/**
 * The Boost sheet: the chips per type (fixed lines for a trial and a profile),
 * the debounced estimate and a not-eligible answer disabling the button, the
 * shortfall turning the footer into Get credits, a start, and each refusal's
 * sentence (already_boosted refetching the target's state).
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { AxiosError, type AxiosResponse } from "axios"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: () => null }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}))
const toast = vi.hoisted(() => ({ show: vi.fn() }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => toast }))
vi.mock("@/shared/components/ui/Portal/Portal", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock("@/shared/hooks/useBodyScrollLock", () => ({ useBodyScrollLock: () => {} }))
vi.mock("@/features/onboarding/hooks/useFocusTrap", () => ({ useFocusTrap: () => {} }))
const navigateAway = vi.hoisted(() => vi.fn())
vi.mock("@/shared/hooks/useBackToClose", () => ({
  useBackToClose: (onClose: () => void) => ({ requestClose: onClose, navigateAway }),
}))
vi.mock("../../services/boosts.api", () => ({
  getBoostPricesApi: vi.fn(),
  getBoostEstimateApi: vi.fn(),
  startBoostApi: vi.fn(),
  getBoostForTargetApi: vi.fn(),
}))

import { PERSON_ACCOUNT } from "@/features/plans/billing"

import { boostKeys } from "../../hooks/useBoosts"
import { getBoostEstimateApi, getBoostPricesApi, startBoostApi } from "../../services/boosts.api"
import { boost, estimate, prices } from "../../testing"
import type { BoostSheetRequest, BoostTargetType } from "../../types"
import BoostSheet from "./BoostSheet"

const getPrices = vi.mocked(getBoostPricesApi)
const getEstimate = vi.mocked(getBoostEstimateApi)
const start = vi.mocked(startBoostApi)

function refusal(status: number, message: string, data: Record<string, unknown>) {
  return new AxiosError("refused", "ERR", undefined, undefined, {
    status,
    data: { success: false, message, data },
  } as AxiosResponse)
}

function request(targetType: BoostTargetType = "post"): BoostSheetRequest {
  return {
    targetType,
    targetId: `${targetType}-1`,
    account: PERSON_ACCOUNT,
    preview: { name: "Match day highlights", subtitle: "Asha Player", image: "" },
  }
}

function mount(targetType: BoostTargetType = "post") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onClose = vi.fn()
  const view = render(
    <QueryClientProvider client={client}>
      <BoostSheet request={request(targetType)} onClose={onClose} />
    </QueryClientProvider>
  )
  return { client, onClose, view }
}

beforeEach(() => {
  vi.clearAllMocks()
  getPrices.mockResolvedValue(prices())
  getEstimate.mockResolvedValue(estimate())
  start.mockResolvedValue(boost())
})

afterEach(cleanup)

describe("the choices per type", () => {
  it("a post: days with credits, distances, the sport switch and four who chips", async () => {
    mount("post")
    expect((await screen.findByRole("radio", { name: /7 days/ })).getAttribute("aria-checked")).toBe("true")
    expect(await screen.findByText("100 credits")).toBeTruthy()
    expect(screen.getByRole("radio", { name: /7 days/ }).textContent).toContain("100 credits")
    expect(screen.getByRole("radio", { name: "Within 50 km" }).getAttribute("aria-checked")).toBe("true")
    expect(screen.getByRole("radio", { name: "Within 250 km" })).toBeTruthy()
    expect(await screen.findByRole("switch", { name: /Only Football people/ })).toBeTruthy()
    for (const name of ["Everyone", "Players", "Coaches & scouts", "Clubs"]) {
      expect(screen.getByRole("radio", { name })).toBeTruthy()
    }
  })

  it("a page: Everyone or Players & parents", async () => {
    mount("page")
    expect(await screen.findByRole("radio", { name: "Players & parents" })).toBeTruthy()
    expect(screen.getByRole("radio", { name: "Everyone" })).toBeTruthy()
    expect(screen.queryByRole("radio", { name: "Clubs" })).toBeNull()
  })

  it("a trial: a fixed line, and no sport switch (always its own sport)", async () => {
    mount("trial")
    expect(await screen.findByText("Players this trial suits")).toBeTruthy()
    await screen.findByText(/About 340 people/)
    expect(screen.queryByRole("switch")).toBeNull()
    expect(screen.queryByRole("radio", { name: "Everyone" })).toBeNull()
  })

  it("a profile: a fixed line", async () => {
    mount("profile")
    expect(await screen.findByText("Clubs, coaches and scouts")).toBeTruthy()
    expect(screen.queryByRole("radio", { name: "Everyone" })).toBeNull()
  })

  it("says what Promoted means", async () => {
    mount()
    expect(
      await screen.findByText(
        "Boosts are labelled Promoted. They never change where anything ranks."
      )
    ).toBeTruthy()
    expect(screen.getByLabelText("Promoted")).toBeTruthy()
  })
})

describe("the estimate", () => {
  it("is asked again 400 ms after a change, with the new options", async () => {
    mount()
    expect(await screen.findByText("About 340 people · near Kochi")).toBeTruthy()
    expect(getEstimate).toHaveBeenCalledTimes(1)
    expect(getEstimate.mock.calls[0][1]).toMatchObject({ radius_km: 50, same_sport: true, who: "everyone" })

    getEstimate.mockResolvedValue(estimate({ people: 1200 }))
    fireEvent.click(screen.getByRole("radio", { name: "Within 100 km" }))
    fireEvent.click(screen.getByRole("radio", { name: "Players" }))
    // Debounced: nothing asked straight away for either tap.
    expect(getEstimate).toHaveBeenCalledTimes(1)
    expect(await screen.findByText("About 1,200 people · near Kochi", {}, { timeout: 2000 })).toBeTruthy()
    expect(getEstimate).toHaveBeenCalledTimes(2)
    expect(getEstimate.mock.calls[1][1]).toMatchObject({ radius_km: 100, who: "players" })
  })

  it("nobody matches yet: an amber note in words, and Boost stays on", async () => {
    getEstimate.mockResolvedValue(estimate({ people: 0 }))
    mount()
    const note = await screen.findByText(
      "No one matches this yet. A wider distance may reach more people."
    )
    expect(note.closest('[role="status"]')).toBeTruthy()
    expect(screen.queryByText(/About 0 people/)).toBeNull()
    const button = screen.getByRole("button", { name: "Boost for 100 credits" }) as HTMLButtonElement
    expect(button.disabled).toBe(false)
  })

  it("nobody matches yet, for a trial: the trial's words", async () => {
    getEstimate.mockResolvedValue(
      estimate({ people: 0, price: { "3": 150, "7": 300, "14": 500 } })
    )
    mount("trial")
    const note = await screen.findByText(
      "No players this trial suits are within this distance yet. Try a wider distance."
    )
    expect(note.closest('[role="status"]')).toBeTruthy()
    expect(screen.queryByText(/No one matches this yet/)).toBeNull()
    const button = screen.getByRole("button", { name: "Boost for 300 credits" }) as HTMLButtonElement
    expect(button.disabled).toBe(false)
  })

  it("someone matches: the usual line and no note", async () => {
    mount()
    expect(await screen.findByText("About 340 people · near Kochi")).toBeTruthy()
    expect(screen.queryByText(/No one matches this yet/)).toBeNull()
    const button = screen.getByRole("button", { name: "Boost for 100 credits" }) as HTMLButtonElement
    expect(button.disabled).toBe(false)
  })

  it("not eligible shows the reason and disables the button", async () => {
    getEstimate.mockResolvedValue(
      estimate({ eligible: false, reason: "Only public posts can be boosted." })
    )
    mount()
    expect(await screen.findByText("Only public posts can be boosted.")).toBeTruthy()
    expect((screen.getByRole("button", { name: "Boost for 100 credits" }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe("the footer", () => {
  it("short of credits: Get credits, with the shortfall, to the wallet", async () => {
    getEstimate.mockResolvedValue(estimate({ balance: 40 }))
    mount()
    expect(await screen.findByText("You need 60 more.")).toBeTruthy()
    const get = screen.getByRole("link", { name: "Get credits" })
    expect(get.getAttribute("href")).toBe("/settings/billing/credits")
    expect(screen.getByText("Balance 40")).toBeTruthy()
    fireEvent.click(get)
    expect(navigateAway).toHaveBeenCalledWith("/settings/billing/credits")
    // A longer boost costs more: the line follows the chosen price.
    fireEvent.click(screen.getByRole("radio", { name: /14 days/ }))
    expect(screen.getByText("You need 135 more.")).toBeTruthy()
  })
})

describe("starting", () => {
  it("sends the choices, toasts and closes", async () => {
    const { onClose } = mount()
    const button = await screen.findByRole("button", { name: "Boost for 100 credits" })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button)
    await waitFor(() => expect(start).toHaveBeenCalled())
    expect(start.mock.calls[0][1]).toEqual({
      target_type: "post",
      target_id: "post-1",
      radius_km: 50,
      same_sport: true,
      who: "everyone",
      days: 7,
    })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Boosted for 7 days", variant: "success" })
    )
  })

  it("a trial sends no who and always its own sport", async () => {
    getEstimate.mockResolvedValue(estimate({ price: { "3": 150, "7": 300, "14": 500 } }))
    mount("trial")
    const button = await screen.findByRole("button", { name: "Boost for 300 credits" })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button)
    await waitFor(() => expect(start).toHaveBeenCalled())
    expect(start.mock.calls[0][1]).not.toHaveProperty("who")
    expect(start.mock.calls[0][1]).toMatchObject({ same_sport: true, target_type: "trial" })
  })

  it("shows a refusal's own sentence and stays open", async () => {
    start.mockRejectedValue(
      refusal(400, "Add a location first, so we know who's nearby.", { code: "no_location" })
    )
    const { onClose } = mount()
    const button = await screen.findByRole("button", { name: "Boost for 100 credits" })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button)
    expect(
      await screen.findByText("Add a location first, so we know who's nearby.")
    ).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("already boosted: says so and refetches the target's state", async () => {
    start.mockRejectedValue(refusal(409, "This is already boosted.", { code: "already_boosted" }))
    const { client } = mount()
    const invalidate = vi.spyOn(client, "invalidateQueries")
    const button = await screen.findByRole("button", { name: "Boost for 100 credits" })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button)
    expect(await screen.findByText("This is already boosted.")).toBeTruthy()
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: boostKeys.forTarget(PERSON_ACCOUNT, "post", "post-1"),
    })
  })

  it("not enough credits turns the footer into Get credits with the server's numbers", async () => {
    start.mockRejectedValue(
      refusal(400, "Not enough credits.", { code: "not_enough_credits", balance: 30, needed: 100 })
    )
    mount()
    const button = await screen.findByRole("button", { name: "Boost for 100 credits" })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button)
    expect(await screen.findByRole("link", { name: "Get credits" })).toBeTruthy()
    expect(screen.getByText("You need 70 more.")).toBeTruthy()
  })
})
