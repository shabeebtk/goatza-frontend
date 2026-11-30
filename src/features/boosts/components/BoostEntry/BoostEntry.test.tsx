// @vitest-environment jsdom
/**
 * The entry points: hidden while boosts are closed, when the viewer may not
 * boost, and when the server says no; "Boost" opens the sheet; a running boost
 * is "Boosted · N days left" to its results. The post's ⋯ row asks the server
 * only once the sheet is open.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: () => null }))
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("../../services/boosts.api", () => ({
  getBoostPricesApi: vi.fn(),
  getBoostForTargetApi: vi.fn(),
}))
// The options sheet's own neighbours, none of which this file is about.
vi.mock("@/features/posts/hooks/usePostMutations", () => ({
  useDeletePost: () => ({ mutate: vi.fn(), isPending: false }),
  useToggleSave: () => ({ mutate: vi.fn() }),
}))
vi.mock("@/features/highlights/hooks/usePromoteToHighlights", () => ({
  usePromoteToHighlights: () => ({ promote: vi.fn(), isPromoting: false }),
}))
vi.mock("@/features/moderation/components/BlockConfirmSheet/BlockConfirmSheet", () => ({
  default: () => null,
}))
vi.mock("@/features/moderation/components/ReportSheet/ReportSheet", () => ({ default: () => null }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: vi.fn() }) }))
vi.mock("@/shared/hooks/useBodyScrollLock", () => ({ useBodyScrollLock: () => {} }))

import { PERSON_ACCOUNT, orgAccount } from "@/features/plans/billing"
import PostOptionsSheet from "@/features/posts/components/PostOptionsSheet/PostOptionsSheet"

import { getBoostForTargetApi, getBoostPricesApi } from "../../services/boosts.api"
import { useBoostSheetStore } from "../../store/boostSheet.store"
import { boost, forTarget, prices } from "../../testing"
import BoostEntry from "./BoostEntry"

const getPrices = vi.mocked(getBoostPricesApi)
const getForTarget = vi.mocked(getBoostForTargetApi)

const PREVIEW = { name: "U17 Open Trial", subtitle: "Bright Academy", image: "" }

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

function entry(canManage = true, variant: "button" | "row" = "button") {
  return wrap(
    <BoostEntry
      targetType="trial"
      targetId="trial-1"
      account={orgAccount("org-1")}
      preview={PREVIEW}
      canManage={canManage}
      label="Boost"
      variant={variant}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useBoostSheetStore.setState({ request: null })
  getPrices.mockResolvedValue(prices())
  getForTarget.mockResolvedValue(forTarget())
})

afterEach(cleanup)

describe("BoostEntry", () => {
  it("opens the sheet for the target, as the account that pays", async () => {
    entry()
    fireEvent.click(await screen.findByRole("button", { name: "Boost" }))
    expect(useBoostSheetStore.getState().request).toEqual({
      targetType: "trial",
      targetId: "trial-1",
      account: orgAccount("org-1"),
      preview: PREVIEW,
    })
  })

  it("is nothing, and asks nothing more, while boosts are closed", async () => {
    getPrices.mockResolvedValue(prices({ boosts_open: false }))
    const { container } = entry()
    await waitFor(() => expect(getPrices).toHaveBeenCalled())
    expect(container.textContent).toBe("")
    expect(getForTarget).not.toHaveBeenCalled()
  })

  it("is nothing, and asks nothing at all, for someone who may not boost", async () => {
    const { container } = entry(false)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(container.textContent).toBe("")
    expect(getPrices).not.toHaveBeenCalled()
    expect(getForTarget).not.toHaveBeenCalled()
  })

  it("is nothing when the server says it can't be boosted", async () => {
    getForTarget.mockResolvedValue(forTarget({ can_boost: false, reason: "Only public trials can be boosted." }))
    const { container } = entry()
    await waitFor(() => expect(getForTarget).toHaveBeenCalled())
    expect(container.textContent).toBe("")
  })

  it("a running boost is 'Boosted · N days left', to its results", async () => {
    getForTarget.mockResolvedValue(
      forTarget({ boost: boost({ id: "b-7", days_left: 6 }), can_boost: false })
    )
    entry()
    const link = await screen.findByRole("link", { name: /Boosted · 6 days left/ })
    expect(link.getAttribute("href")).toBe("/organization/admin/org-1/boosts/b-7")
  })

  it("the row shows its label and line", async () => {
    wrap(
      <BoostEntry
        targetType="profile"
        targetId="me"
        account={PERSON_ACCOUNT}
        preview={PREVIEW}
        canManage
        label="Boost profile"
        description="Get seen by clubs, coaches and scouts nearby"
        variant="row"
      />
    )
    expect(await screen.findByText("Boost profile")).toBeTruthy()
    expect(screen.getByText("Get seen by clubs, coaches and scouts nearby")).toBeTruthy()
  })
})

describe("the post's ⋯ row", () => {
  const sheet = (boostOption?: Parameters<typeof PostOptionsSheet>[0]["boost"], isOwn = true) =>
    wrap(
      <PostOptionsSheet
        postId="post-1"
        isOwn={isOwn}
        onClose={vi.fn()}
        boost={boostOption}
      />
    )

  it("'Boost post' once the server says so, opening the sheet", async () => {
    sheet({ account: PERSON_ACCOUNT, preview: PREVIEW })
    fireEvent.click(await screen.findByRole("button", { name: "Boost post" }))
    expect(getForTarget).toHaveBeenCalledWith(PERSON_ACCOUNT, "post", "post-1")
    expect(useBoostSheetStore.getState().request?.targetType).toBe("post")
  })

  it("'View boost' while one runs, to its results", async () => {
    getForTarget.mockResolvedValue(forTarget({ boost: boost({ id: "b-9" }) }))
    sheet({ account: PERSON_ACCOUNT, preview: PREVIEW })
    fireEvent.click(await screen.findByRole("button", { name: "View boost" }))
    expect(router.push).toHaveBeenCalledWith("/settings/boosts/b-9")
  })

  it("asks nothing for a post that isn't yours to boost", async () => {
    sheet(undefined)
    await screen.findByRole("button", { name: /Save Post/ })
    expect(getPrices).not.toHaveBeenCalled()
    expect(getForTarget).not.toHaveBeenCalled()
    expect(screen.queryByRole("button", { name: "Boost post" })).toBeNull()
  })
})
