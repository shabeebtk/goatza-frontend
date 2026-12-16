// @vitest-environment jsdom
/**
 * The preview's Follow / Message / More are pictures of buttons. Players
 * tapped them, nothing happened, and they thought onboarding was broken — so
 * they are visibly disabled now, with a caption saying what the card is.
 */

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@iconify/react", () => ({ Icon: () => <span /> }))

import ProfilePreviewCard from "./ProfilePreviewCard"

const profile = {
  id: "u1",
  username: "arjunnair",
  role: "player",
  name: "Arjun Nair",
  profile_photo: "",
  cover_photo: "",
  headline: "Winger · Kozhikode",
  about: "",
  height_cm: null,
  weight_kg: null,
  location: null,
  followers_count: 0,
  following_count: 0,
  connections_count: 0,
  created_at: "2026-12-01T00:00:00Z",
  primary_sport: null,
} as never

afterEach(cleanup)

describe("ProfilePreviewCard", () => {
  it("marks Follow, Message and More as disabled and out of the tab order", () => {
    render(<ProfilePreviewCard profile={profile} onEditPhoto={vi.fn()} />)

    for (const name of ["Follow", "Message", "More options"]) {
      const button = screen.getByRole("button", { name })
      expect(button.getAttribute("aria-disabled")).toBe("true")
      expect(button.getAttribute("tabindex")).toBe("-1")
    }
  })

  it("says what the card is", () => {
    render(<ProfilePreviewCard profile={profile} onEditPhoto={vi.fn()} />)

    expect(screen.getByText("This is how others see your profile")).toBeTruthy()
  })
})
