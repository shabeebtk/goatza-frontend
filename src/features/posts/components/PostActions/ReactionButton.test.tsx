// @vitest-environment jsdom

/**
 * ReactionButton — what reaches the server.
 *
 * The reactions got a new look (Fluent emoji, a picker that animates in and
 * out), and none of that may change the request: picking a reaction sends the
 * same `{ post_id, type }` with the same type strings the API has always
 * taken. The mutation hook is mocked, so this is only the button's half.
 *
 * The picker is opened the phone's way, a 600 ms long-press, on fake timers.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Post } from "@/features/posts/services/posts.api"
import ReactionButton from "./ReactionButton"

const mutate = vi.hoisted(() => vi.fn())

vi.mock("@iconify/react", () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
  loadIcons: vi.fn(),
}))
vi.mock("@/features/posts/hooks/usePostMutations", () => ({
  useToggleLike: () => ({ mutate, isPending: false }),
}))
vi.mock("@/features/profile/context/PublicProfileContext", () => ({
  usePublicProfile: () => null,
}))

const post = (reaction: Post["reaction"] = { is_reacted: false, type: null }) =>
  ({ id: "post-1", likes_count: 3, reaction }) as unknown as Post

const like = () => screen.getByRole("button", { name: /^(Like|Reacted:)/ })

/** Long-press the like button until the picker is up. */
function openPicker() {
  fireEvent.touchStart(like())
  act(() => {
    vi.advanceTimersByTime(600)
  })
  fireEvent.touchEnd(like())
  return screen.getByRole("menu", { name: "Choose reaction" })
}

beforeEach(() => {
  vi.useFakeTimers()
  // No hover device, no reduced motion: jsdom has no matchMedia of its own.
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }),
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  mutate.mockReset()
})

describe("ReactionButton", () => {
  it("offers the four reactions, in order, in the picker", () => {
    render(<ReactionButton post={post()} queryParams={{}} />)

    openPicker()

    expect(screen.getAllByRole("menuitem").map((item) => item.getAttribute("aria-label"))).toEqual([
      "Like",
      "Fire",
      "Respect",
      "Funny",
    ])
  })

  it.each([
    ["Like", "like"],
    ["Fire", "fire"],
    ["Respect", "respect"],
    ["Funny", "funny"],
  ])("picking %s sends type %s", (label, type) => {
    render(<ReactionButton post={post()} queryParams={{}} />)

    openPicker()
    fireEvent.click(screen.getByRole("menuitem", { name: label }))

    expect(mutate).toHaveBeenCalledTimes(1)
    expect(mutate).toHaveBeenCalledWith({ post_id: "post-1", type })
  })

  it("a tap likes a post nobody has reacted to", () => {
    render(<ReactionButton post={post()} queryParams={{}} />)

    fireEvent.click(like())

    expect(mutate).toHaveBeenCalledWith({ post_id: "post-1", type: "like" })
  })

  it("a tap on a reacted post sends its own type again, which takes it off", () => {
    render(<ReactionButton post={post({ is_reacted: true, type: "fire" })} queryParams={{}} />)

    expect(like().getAttribute("aria-label")).toBe("Reacted: Fire")
    fireEvent.click(like())

    expect(mutate).toHaveBeenCalledWith({ post_id: "post-1", type: "fire" })
  })
})
