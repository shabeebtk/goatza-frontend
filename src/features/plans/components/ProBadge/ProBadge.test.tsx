// @vitest-environment jsdom
/**
 * The Pro badge: on an avatar only when it is told to, and on the search and
 * explore cards.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}))
vi.mock("@/shared/services/navigation.service", () => ({
  useNavigation: () => ({ toProfile: (username: string) => `/profile/${username}` }),
}))

import OrgCard from "@/shared/components/entity/OrgCard/OrgCard"
import UserCard from "@/shared/components/entity/UserCard/UserCard"
import Avatar from "@/shared/components/ui/Avatar/Avatar"
import ProBadge from "./ProBadge"

const badge = () => screen.queryByRole("img", { name: "Goatza Pro" })

afterEach(cleanup)

describe("ProBadge", () => {
  it("has a name of its own and reads PRO", () => {
    render(<ProBadge />)
    expect(badge()?.textContent).toBe("PRO")
  })
})

describe("Avatar", () => {
  it.each(["sm", "md", "lg", "xl"] as const)("draws it at %s", (size) => {
    render(<Avatar initials="AB" size={size} pro />)
    expect(badge()).toBeTruthy()
  })

  it("draws nothing without pro, or with pro unknown", () => {
    render(<Avatar initials="AB" />)
    expect(badge()).toBeNull()
    render(<Avatar initials="AB" pro={undefined} />)
    expect(badge()).toBeNull()
    render(<Avatar initials="AB" pro={false} />)
    expect(badge()).toBeNull()
  })

  it("draws nothing at xs, where it could not be read", () => {
    render(<Avatar initials="AB" size="xs" pro />)
    expect(badge()).toBeNull()
  })

  it("keeps the online dot beside it, and the caller's own class", () => {
    const { container } = render(<Avatar initials="AB" pro online className="mine" />)
    expect(badge()).toBeTruthy()
    expect(screen.getByLabelText("Online")).toBeTruthy()
    expect(container.firstElementChild?.className).toContain("mine")
  })
})

describe("the cards in search and explore", () => {
  it("a player's", () => {
    const { rerender } = render(<UserCard user={{ username: "asha", name: "Asha", is_pro: true }} />)
    expect(badge()).toBeTruthy()
    rerender(<UserCard user={{ username: "asha", name: "Asha" }} />)
    expect(badge()).toBeNull()
  })

  it("an organization's", () => {
    const { rerender } = render(
      <OrgCard org={{ username: "dreamfc", name: "Dream FC", is_pro: true }} />
    )
    expect(badge()).toBeTruthy()
    rerender(<OrgCard org={{ username: "dreamfc", name: "Dream FC" }} />)
    expect(badge()).toBeNull()
  })
})
