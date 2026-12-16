// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  finishProfileHiddenKey,
  profileChecklist,
  readFinishProfileHidden,
  resetFinishProfileHiddenForTests,
  subscribeFinishProfileHidden,
  writeFinishProfileHidden,
  type ChecklistFacts,
} from "./profileChecklist"

const nothing: ChecklistFacts = {
  username: "arjunnair",
  profilePhoto: "",
  headline: "",
  about: "",
  careerCount: 0,
  highlightCount: 0,
  hasTraining: false,
  matchCount: 0,
}

const everything: ChecklistFacts = {
  username: "arjunnair",
  profilePhoto: "https://media/p.webp",
  headline: "Winger",
  about: "",
  careerCount: 1,
  highlightCount: 2,
  hasTraining: true,
  matchCount: 3,
}

describe("profileChecklist", () => {
  it("has the six things, in order, none done for a new player", () => {
    const items = profileChecklist(nothing)

    expect(items.map((i) => i.key)).toEqual(["photo", "about", "career", "highlight", "training", "match"])
    expect(items.every((i) => !i.done)).toBe(true)
  })

  it("all done for a finished profile", () => {
    expect(profileChecklist(everything).every((i) => i.done)).toBe(true)
  })

  it("a headline OR an about is enough, and whitespace is not", () => {
    const done = (facts: Partial<ChecklistFacts>) =>
      profileChecklist({ ...nothing, ...facts }).find((i) => i.key === "about")!.done

    expect(done({ about: "I play on the left" })).toBe(true)
    expect(done({ headline: "Winger" })).toBe(true)
    expect(done({ headline: "   " })).toBe(false)
  })

  it("each item links to where it is done", () => {
    const hrefs = Object.fromEntries(profileChecklist(nothing).map((i) => [i.key, i.href]))

    expect(hrefs).toEqual({
      photo: "/profile/arjunnair",
      about: "/profile/arjunnair",
      career: "/profile/arjunnair",
      highlight: "/highlights/manage",
      training: "/training",
      match: "/matches",
    })
  })
})

describe("Hide, per user", () => {
  beforeEach(() => {
    localStorage.clear()
    resetFinishProfileHiddenForTests()
  })

  it("is remembered for that user only", () => {
    writeFinishProfileHidden("u1")

    expect(readFinishProfileHidden("u1")).toBe(true)
    expect(readFinishProfileHidden("u2")).toBe(false)
    expect(localStorage.getItem(finishProfileHiddenKey("u1"))).toBe("1")
  })

  it("storage that throws reads as shown, and a write that throws is not a crash", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError")
    })
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError")
    })

    expect(readFinishProfileHidden("u1")).toBe(false)
    expect(() => writeFinishProfileHidden("u1")).not.toThrow()
    // The write failed, but the card stays hidden for this visit.
    expect(readFinishProfileHidden("u1")).toBe(true)

    get.mockRestore()
    set.mockRestore()
  })

  it("tells every subscriber when a card is hidden", () => {
    const listener = vi.fn()
    const unsubscribe = subscribeFinishProfileHidden(listener)

    writeFinishProfileHidden("u1")
    unsubscribe()
    writeFinishProfileHidden("u2")

    expect(listener).toHaveBeenCalledTimes(1)
  })
})
