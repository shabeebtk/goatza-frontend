// @vitest-environment jsdom
/**
 * The plan rows in Settings: always a way to Billing, with the plan's name once
 * it is known. A plan must never put an error on Settings.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}))
vi.mock("@iconify/react", () => ({ Icon: () => null }))
vi.mock("../../services/plans.api", () => ({ getEntitlementsApi: vi.fn() }))
vi.mock("../../credits/services/credits.api", () => ({ getWalletApi: vi.fn() }))

import { useAuthStore } from "@/store/auth.store"
import { getWalletApi } from "../../credits/services/credits.api"
import { wallet } from "../../credits/testing"
import { getEntitlementsApi } from "../../services/plans.api"
import { entitlements } from "../../testing"
import PlanSettingsRow from "./PlanSettingsRow"

const getEntitlements = vi.mocked(getEntitlementsApi)

const PERSON = entitlements({
  account: { type: "person", id: "user-1" },
  plan: { key: "player_pro", name: "Player Pro", tier: "pro", is_default: false },
})

function mount(props: React.ComponentProps<typeof PlanSettingsRow>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PlanSettingsRow {...props} />
    </QueryClientProvider>
  )
}

function actAs(actorType: "user" | "organization", actorId: string | null) {
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: "user-1" },
    actorType,
    actorId,
  } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
  actAs("user", null)
  vi.mocked(getWalletApi).mockReturnValue(new Promise(() => undefined))
})

afterEach(cleanup)

describe("PlanSettingsRow", () => {
  it("names the person's plan and leads to their Billing", async () => {
    getEntitlements.mockResolvedValue(PERSON)
    mount({ audience: "person", label: "Plan & billing" })

    const row = screen.getByRole("link")
    expect(row.getAttribute("href")).toBe("/settings/billing")
    await waitFor(() => expect(row.textContent).toContain("Player Pro"))
    expect(row.textContent).toContain("Plan & billing")
    expect(getEntitlements).toHaveBeenCalledWith({ type: "user" })
  })

  it("names the org's and leads to the club's Billing, asking as the org", async () => {
    actAs("organization", "org-1")
    getEntitlements.mockResolvedValue(entitlements())
    mount({ audience: "organization", accountId: "org-1", label: "Plan & billing" })

    const row = screen.getByRole("link")
    expect(row.getAttribute("href")).toBe("/organization/admin/org-1/billing")
    await waitFor(() => expect(row.textContent).toContain("Free"))
    expect(getEntitlements).toHaveBeenCalledWith({ type: "organization", id: "org-1" })
  })

  it("is the row without a plan name while it loads", () => {
    getEntitlements.mockReturnValue(new Promise(() => undefined))
    mount({ audience: "person", label: "Plan & billing" })
    expect(screen.getByRole("link").textContent).toBe("Plan & billing")
  })

  it("never shows an error: the row stays, without a plan name", async () => {
    getEntitlements.mockRejectedValue(new Error("down"))
    mount({ audience: "person", label: "Plan & billing" })
    await waitFor(() => expect(getEntitlements).toHaveBeenCalled())
    expect(screen.getByRole("link").textContent).toBe("Plan & billing")
  })

  it("names no plan from another account's answer", async () => {
    getEntitlements.mockResolvedValue(PERSON)
    mount({ audience: "organization", accountId: "org-1", label: "Plan & billing" })
    await waitFor(() => expect(getEntitlements).toHaveBeenCalled())
    expect(screen.getByRole("link").textContent).toBe("Plan & billing")

    cleanup()
    actAs("organization", "org-2")
    getEntitlements.mockResolvedValue(entitlements({ account: { type: "organization", id: "org-2" } }))
    mount({ audience: "organization", accountId: "org-1", label: "Plan & billing" })
    await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(2))
    expect(screen.getByRole("link").textContent).toBe("Plan & billing")
  })

  it("asks for nothing signed out", () => {
    useAuthStore.setState({ isAuthenticated: false } as never)
    mount({ audience: "person", label: "Plan & billing" })
    expect(getEntitlements).not.toHaveBeenCalled()
    expect(getWalletApi).not.toHaveBeenCalled()
  })

  it("adds a Credits row under it while credits are open", async () => {
    getEntitlements.mockResolvedValue(PERSON)
    vi.mocked(getWalletApi).mockResolvedValue(wallet({ balance: 1240 }))
    mount({ audience: "person", label: "Plan & billing" })
    const credits = await screen.findByRole("link", { name: /Credits/ })
    expect(credits.getAttribute("href")).toBe("/settings/billing/credits")
    expect(credits.textContent).toContain("1,240 credits")
  })

  it("leads a club's Credits row to the club's wallet, asking as the club", async () => {
    actAs("organization", "org-1")
    getEntitlements.mockResolvedValue(entitlements())
    vi.mocked(getWalletApi).mockResolvedValue(wallet())
    mount({ audience: "organization", accountId: "org-1", label: "Plan & billing" })
    const credits = await screen.findByRole("link", { name: /Credits/ })
    expect(credits.getAttribute("href")).toBe("/organization/admin/org-1/billing/credits")
    expect(getWalletApi).toHaveBeenCalledWith({ kind: "organization", orgId: "org-1" })
  })

  it("has no Credits row while credits are closed", async () => {
    getEntitlements.mockResolvedValue(PERSON)
    vi.mocked(getWalletApi).mockResolvedValue(wallet({ credits_open: false }))
    mount({ audience: "person", label: "Plan & billing" })
    await waitFor(() => expect(getWalletApi).toHaveBeenCalled())
    expect(screen.getAllByRole("link")).toHaveLength(1)
  })
})
