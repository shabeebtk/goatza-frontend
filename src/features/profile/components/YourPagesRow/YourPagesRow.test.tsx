// @vitest-environment jsdom
/** "Your pages" on a club manager's own profile: each page, or the way to make one. */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ organizations: undefined as unknown }))

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span /> }))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("@/features/organization/hooks/useOrganizations", () => ({
  useOrganizations: () => ({ data: mocks.organizations }),
}))

import YourPagesRow from "./YourPagesRow"

const hrefs = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"))

afterEach(cleanup)

describe("YourPagesRow", () => {
  it("links to each page they run, and offers no new one", () => {
    mocks.organizations = [
      { id: "org-1", name: "Kannur FC", username: "kannurfc" },
      { id: "org-2", name: "Calicut Academy", username: "calicut" },
    ]
    render(<YourPagesRow />)
    expect(hrefs()).toEqual(["/organization/profile/kannurfc", "/organization/profile/calicut"])
  })

  it("with no page, leads to making one", () => {
    mocks.organizations = []
    render(<YourPagesRow />)
    expect(screen.getByRole("link", { name: "Create your club page" })).toBeTruthy()
    expect(hrefs()).toEqual(["/organization/create"])
  })

  it("is nothing until the list is known", () => {
    mocks.organizations = undefined
    expect(render(<YourPagesRow />).container.innerHTML).toBe("")
  })
})
