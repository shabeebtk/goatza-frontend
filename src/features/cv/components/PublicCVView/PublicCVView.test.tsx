// @vitest-environment jsdom
/**
 * The public CV's design and mark: `data-design` on the sheet picks the look,
 * "Made with Goatza" follows `show_branding`, and the print-only URL line is
 * always there. Both values arrive already resolved by the server.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { PublicCV } from "../../services/cv.api"
import PublicCVView from "./PublicCVView"

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}))
vi.mock("@/shared/components/ui/Avatar/Avatar", () => ({ default: () => <span data-avatar="" /> }))
vi.mock("./CVActions", () => ({ default: () => <div data-testid="actions" /> }))

const URL = "https://goatza.com/cv/asha"

function cv(overrides: Partial<PublicCV> = {}): PublicCV {
  return {
    profile: {
      id: "user-1",
      username: "asha",
      role: "player",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      name: "Asha Player",
      headline: "Winger",
      about: "",
      profile_photo: "",
      cover_photo: "",
      followers_count: 0,
      following_count: 0,
      connections_count: 0,
      height_cm: null,
      weight_kg: null,
      age_group: "Senior",
      location: null,
      sports: [],
      positions: [],
      primary_sport: null,
    } as unknown as PublicCV["profile"],
    views_count: 0,
    ...overrides,
  }
}

const sheet = (container: HTMLElement) => container.querySelector("article") as HTMLElement

afterEach(() => cleanup())

describe("PublicCVView design", () => {
  it("puts the server's design on the sheet", () => {
    const { container } = render(
      <PublicCVView username="asha" cv={cv({ design: "pitch", show_branding: true })} url={URL} />
    )
    expect(sheet(container).getAttribute("data-design")).toBe("pitch")
  })

  it("reads a payload without a design as classic with the mark", () => {
    const { container } = render(<PublicCVView username="asha" cv={cv()} url={URL} />)
    expect(sheet(container).getAttribute("data-design")).toBe("classic")
    expect(screen.getByText("Made with Goatza")).toBeTruthy()
  })

  it("reads an unknown design as classic", () => {
    const { container } = render(
      <PublicCVView username="asha" cv={cv({ design: "neon" as never })} url={URL} />
    )
    expect(sheet(container).getAttribute("data-design")).toBe("classic")
  })

  it("hides the mark when show_branding is false, and keeps the print URL", () => {
    render(<PublicCVView username="asha" cv={cv({ design: "minimal", show_branding: false })} url={URL} />)
    expect(screen.queryByText("Made with Goatza")).toBeNull()
    expect(screen.getByText(URL)).toBeTruthy()
  })

  it("shows the mark when show_branding is true", () => {
    render(<PublicCVView username="asha" cv={cv({ design: "minimal", show_branding: true })} url={URL} />)
    expect(screen.getByText("Made with Goatza")).toBeTruthy()
    expect(screen.getByText(URL)).toBeTruthy()
  })
})

describe("PublicCVView season", () => {
  const season = {
    season: 2026,
    matches: 1,
    goals: 1,
    assists: 2,
    wins: 1,
    draws: 0,
    losses: 0,
    clean_sheets: 0,
    hat_tricks: 1,
    player_of_match_count: 0,
  }

  it("shows the season's totals in words that fit the count", () => {
    render(<PublicCVView username="asha" cv={cv({ season })} url={URL} />)
    const block = screen.getByRole("heading", { name: "This season · 2026" }).closest("section")
    const text = block?.textContent ?? ""
    expect(text).toContain("Match1")
    expect(text).toContain("Goal1")
    expect(text).toContain("Assists2")
    expect(text).toContain("1 · 0 · 0")
    expect(screen.getByText("1 hat-trick")).toBeTruthy()
    expect(text).not.toContain("clean sheet")
  })

  it("has no season section when the server sends none", () => {
    render(<PublicCVView username="asha" cv={cv()} url={URL} />)
    expect(screen.queryByText(/This season/)).toBeNull()
  })
})

describe("PublicCVView cover", () => {
  const COVER = "https://cdn.test/covers/asha.webp"
  const withCover = (cover_photo: string) =>
    cv({ profile: { ...cv().profile, cover_photo } as PublicCV["profile"] })

  it("no cover photo draws the pitch artwork", () => {
    const { container } = render(<PublicCVView username="asha" cv={cv()} url={URL} />)
    expect(container.querySelector("[data-default-art='cover']")).toBeTruthy()
  })

  it("a cover photo draws no artwork", () => {
    const { container } = render(<PublicCVView username="asha" cv={withCover(COVER)} url={URL} />)
    expect(container.querySelector(`img[src='${COVER}']`)).toBeTruthy()
    expect(container.querySelector("[data-default-art]")).toBeNull()
  })

  it("a cover photo that fails to load falls back to the artwork", () => {
    const { container } = render(<PublicCVView username="asha" cv={withCover(COVER)} url={URL} />)
    fireEvent.error(container.querySelector(`img[src='${COVER}']`)!)
    expect(container.querySelector(`img[src='${COVER}']`)).toBeNull()
    expect(container.querySelector("[data-default-art='cover']")).toBeTruthy()
  })
})
