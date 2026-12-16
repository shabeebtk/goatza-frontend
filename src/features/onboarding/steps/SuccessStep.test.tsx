// @vitest-environment jsdom
/**
 * The last onboarding screen sends somebody who came to run a club to the
 * create-a-page form, and everybody else to the feed.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useAuthStore } from "@/store/auth.store"

const mocks = vi.hoisted(() => ({ push: vi.fn(), complete: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("../hooks/useCompleteOnboarding", () => ({
  useCompleteOnboarding: () => ({ mutateAsync: mocks.complete, isPending: false }),
}))

import SuccessStep from "./SuccessStep"

const as = (role: string) =>
  useAuthStore.setState({ user: { id: "u1", name: "Priya Nair", username: "priya", role } } as never)

beforeEach(() => {
  mocks.push.mockReset()
  mocks.complete.mockReset().mockResolvedValue(undefined)
})

afterEach(cleanup)

describe("SuccessStep", () => {
  it("sends club and academy management to create their page", async () => {
    as("org_user")
    render(<SuccessStep />)

    fireEvent.click(screen.getByRole("button", { name: "Create your club page →" }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/organization/create"))
    expect(mocks.complete).toHaveBeenCalledTimes(1)
  })

  it("still offers them the feed underneath", async () => {
    as("org_user")
    render(<SuccessStep />)

    fireEvent.click(screen.getByRole("button", { name: "Go to your feed" }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/home"))
  })

  it.each(["player", "coach", "scout"])("sends a %s to the feed, with nothing about a page", async (role) => {
    as(role)
    render(<SuccessStep />)

    expect(screen.queryByText(/Create your club page/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Go to your feed →" }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/home"))
  })

  it("goes nowhere when finishing fails", async () => {
    mocks.complete.mockRejectedValue(new Error("down"))
    as("org_user")
    render(<SuccessStep />)

    fireEvent.click(screen.getByRole("button", { name: "Create your club page →" }))
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't finish setup")
    expect(mocks.push).not.toHaveBeenCalled()
  })
})
