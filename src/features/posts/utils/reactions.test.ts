/**
 * reactions — the one table every reaction surface reads (the like button,
 * the picker, the stats row's bubbles, the reactions list).
 *
 * The look changed to Fluent 3D emoji; the TYPES are the server's and must
 * not. So what is pinned here is: exactly like / fire / respect / funny, every
 * icon from the `fluent-emoji` set, an unknown type falling back to Like, and
 * the derived map agreeing with the table.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

const loadIcons = vi.hoisted(() => vi.fn())
vi.mock("@iconify/react", () => ({ loadIcons }))

import {
  DEFAULT_REACTION,
  getTopReactions,
  preloadReactionIcons,
  REACTION_META,
  REACTIONS,
  reactionMeta,
} from "./reactions"

describe("REACTIONS", () => {
  it("are exactly the server's four types, Like first", () => {
    expect(REACTIONS.map((r) => r.type)).toEqual(["like", "fire", "respect", "funny"])
    expect(DEFAULT_REACTION.type).toBe("like")
  })

  it("draw every icon from the fluent-emoji set", () => {
    for (const reaction of REACTIONS) {
      expect(reaction.icon).toMatch(/^fluent-emoji:[a-z0-9-]+$/)
    }
  })

  it("give each reaction its own icon and a label", () => {
    expect(new Set(REACTIONS.map((r) => r.icon)).size).toBe(REACTIONS.length)
    expect(REACTIONS.map((r) => r.label)).toEqual(["Like", "Fire", "Respect", "Funny"])
    for (const reaction of REACTIONS) expect(reaction.color).toBeTruthy()
  })
})

describe("reactionMeta", () => {
  it.each(["like", "fire", "respect", "funny"])("returns the entry for %s", (type) => {
    const meta = reactionMeta(type)
    expect(meta.type).toBe(type)
    expect(meta).toBe(REACTIONS.find((r) => r.type === type))
  })

  it.each([null, undefined, "", "love", "LIKE"])("reads %s as Like", (type) => {
    expect(reactionMeta(type)).toBe(DEFAULT_REACTION)
  })
})

describe("REACTION_META", () => {
  it("mirrors REACTIONS, icon and colour, type for type", () => {
    expect(Object.keys(REACTION_META)).toEqual(REACTIONS.map((r) => r.type))
    for (const reaction of REACTIONS) {
      expect(REACTION_META[reaction.type]).toEqual({ icon: reaction.icon, color: reaction.color })
    }
  })
})

describe("getTopReactions", () => {
  it("lists up to three used reactions, most used first, with their icons", () => {
    const top = getTopReactions({ like: 2, fire: 9, respect: 0, funny: 4 })

    expect(top.map((r) => r.type)).toEqual(["fire", "funny", "like"])
    expect(top[0].icon).toBe(reactionMeta("fire").icon)
  })

  it("draws a type it does not know with Like's look", () => {
    expect(getTopReactions({ love: 1 })).toEqual([
      { type: "love", icon: DEFAULT_REACTION.icon, color: DEFAULT_REACTION.color },
    ])
  })

  it("is empty with no breakdown", () => {
    expect(getTopReactions(undefined)).toEqual([])
  })
})

describe("preloadReactionIcons", () => {
  beforeEach(() => {
    loadIcons.mockClear()
  })

  it("asks for all four icons in one request, once per page load", () => {
    preloadReactionIcons()
    preloadReactionIcons()

    expect(loadIcons).toHaveBeenCalledTimes(1)
    expect(loadIcons).toHaveBeenCalledWith(REACTIONS.map((r) => r.icon))
  })
})
