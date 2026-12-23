// @vitest-environment jsdom
/**
 * Promoted cards: every type labelled, a promoted post opening its OWN
 * single-post viewer (never the list's), and the Recruitments rail drawing up
 * to two and nothing when the server sent none.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: () => null }))
const seen = vi.hoisted(() => ({ viewer: [] as unknown[] }))
vi.mock("@/features/posts/components/PostCard/PostCard", async () => {
  const { usePostViewer } = await import(
    "@/features/posts/components/PostViewer/PostViewerProvider"
  )
  return {
    default: function PostCardProbe({ promoted }: { promoted?: boolean }) {
      seen.viewer.push(usePostViewer())
      return <article data-promoted={String(!!promoted)}>post</article>
    },
  }
})
vi.mock("@/features/posts/components/PostViewer/PostViewer", () => ({ default: () => null }))
vi.mock("@/features/recruitments/components/RecruitmentCard/RecruitmentCard", () => ({
  default: ({ recruitment, layout }: { recruitment: { title: string }; layout?: string }) => (
    <span data-layout={layout ?? "poster"}>{recruitment.title}</span>
  ),
}))
vi.mock("@/shared/components/entity/OrgCard/OrgCard", () => ({
  default: ({ org }: { org: { name: string } }) => <span>{org.name}</span>,
}))
vi.mock("@/shared/components/entity/UserCard/UserCard", () => ({
  default: ({ user }: { user: { name: string } }) => <span>{user.name}</span>,
}))
vi.mock("@/features/connections/components/FollowButton/FollowButton", () => ({
  default: () => <button type="button">Follow</button>,
}))
vi.mock("../../beacons", () => ({
  usePromotedBeacon: () => ({ attach: () => {}, onClickCapture: () => {} }),
}))

import { OutsideListViewer } from "@/features/posts/components/PostViewer/PostViewerProvider"

import { promotedPage, promotedProfile } from "../../testing"
import type { PromotedItem } from "../../types"
import PromotedTrialsRail from "../PromotedTrialsRail/PromotedTrialsRail"
import PromotedCard from "./PromotedCard"

afterEach(() => {
  cleanup()
  seen.viewer = []
})

const trial = (id: string): PromotedItem => ({
  boost_id: `boost-${id}`,
  type: "trial",
  promoted: true,
  item: { id, title: `Trial ${id}`, match_score: 70 },
})

describe("PromotedCard", () => {
  it("labels a page, a profile and a trial", () => {
    render(
      <>
        <PromotedCard promo={promotedPage()} surface="explore_orgs" />
        <PromotedCard promo={promotedProfile()} surface="explore_players" />
        <PromotedCard promo={trial("t1")} surface="discover" />
      </>
    )
    expect(screen.getAllByLabelText("Promoted")).toHaveLength(3)
    expect(screen.getByText("Bright Academy")).toBeTruthy()
    expect(screen.getByText("Bilal Player")).toBeTruthy()
    expect(screen.getByText("Trial t1")).toBeTruthy()
  })

  it("a post is a PostCard marked promoted, outside the list's viewer", () => {
    render(
      <PromotedCard
        promo={{ boost_id: "b-p", type: "post", promoted: true, item: { id: "p1" } }}
        surface="feed"
      />
    )
    expect(screen.getByText("post").getAttribute("data-promoted")).toBe("true")
    // null: the card falls back to its own single-post viewer.
    expect(seen.viewer).toEqual([null])
  })
})

describe("OutsideListViewer", () => {
  it("hides the list's viewer from what it wraps", () => {
    render(
      <OutsideListViewer>
        <PromotedCard
          promo={{ boost_id: "b-p", type: "post", promoted: true, item: { id: "p1" } }}
          surface="feed"
        />
      </OutsideListViewer>
    )
    expect(seen.viewer[0]).toBeNull()
  })
})

describe("PromotedTrialsRail", () => {
  it("draws up to two", () => {
    render(<PromotedTrialsRail items={[trial("a"), trial("b"), trial("c")]} />)
    expect(screen.getByRole("region", { name: "Promoted trials" })).toBeTruthy()
    expect(screen.getAllByLabelText("Promoted")).toHaveLength(2)
    expect(screen.queryByText("Trial c")).toBeNull()
  })

  it("keeps the poster: a rail scrolls sideways, the compact row is for lists", () => {
    render(<PromotedTrialsRail items={[trial("a"), trial("b")]} />)
    expect(screen.getByText("Trial a").getAttribute("data-layout")).toBe("poster")
    expect(screen.getByText("Trial b").getAttribute("data-layout")).toBe("poster")
  })

  it("draws nothing when the server sent none", () => {
    const { container } = render(<PromotedTrialsRail items={undefined} />)
    expect(container.innerHTML).toBe("")
    const again = render(<PromotedTrialsRail items={[]} />)
    expect(again.container.innerHTML).toBe("")
  })
})
