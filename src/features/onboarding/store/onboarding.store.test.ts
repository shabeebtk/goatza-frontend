// @vitest-environment jsdom
/**
 * The onboarding flow's shape and memory.
 *
 *   * A confirmed role (email sign-up asks it on the form) skips the role step:
 *     a player goes identity → sports → details → preview → success, anyone
 *     else identity → success. Google sign-in (role unconfirmed) still asks.
 *   * The step, branch and role survive a reload — for THAT user only — and
 *     are forgotten on finish and on "Skip for now".
 */

import { beforeEach, describe, expect, it } from "vitest"

import {
  ONBOARDING_PROGRESS_KEY,
  flowForBranch,
  resumeIndex,
  useOnboardingStore,
} from "./onboarding.store"

const store = () => useOnboardingStore.getState()

const saved = () => {
  const raw = localStorage.getItem(ONBOARDING_PROGRESS_KEY)
  return raw ? JSON.parse(raw).state.saved : null
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  useOnboardingStore.setState({ saved: null })
  store().reset()
})

describe("the flows", () => {
  it("a confirmed player starts at identity, five steps", () => {
    store().start("player", { userId: "u1", roleConfirmed: true })

    expect(store().steps()).toEqual(["identity", "sports", "details", "preview", "success"])
    expect(store().currentStep()).toBe("identity")
  })

  it("a confirmed coach does identity then finishes", () => {
    store().start("coach", { userId: "u1", roleConfirmed: true })

    expect(store().steps()).toEqual(["identity", "success"])
  })

  it("an unconfirmed role (Google) is asked first", () => {
    store().start("player", { userId: "u1", roleConfirmed: false })

    expect(store().steps()[0]).toBe("role")
    expect(store().steps()).toHaveLength(6)
  })

  it("no options at all keeps the old full flow", () => {
    store().start(null)

    expect(store().steps()).toEqual(["role", "identity", "success"])
  })

  it("flowForBranch is the one place the shapes live", () => {
    expect(flowForBranch("other", false)).toEqual(["identity", "success"])
    expect(flowForBranch("player", true)[0]).toBe("role")
  })
})

describe("saved progress", () => {
  it("is written as the player moves and stamped with their id", () => {
    store().start("player", { userId: "u1", roleConfirmed: true })
    store().next()
    store().next()

    expect(saved()).toMatchObject({ userId: "u1", stepIndex: 2, branch: "player", includeRole: false })
  })

  it("resumes on the same step after a reload", () => {
    store().start("player", { userId: "u1", roleConfirmed: true })
    store().next()
    store().next()
    // A reload: the page's state is gone, the stored progress is not.
    useOnboardingStore.setState({ active: false, stepIndex: 0 })

    store().start("player", { userId: "u1", roleConfirmed: true })

    expect(store().currentStep()).toBe("details")
  })

  it("another account on the same phone starts fresh", () => {
    store().start("player", { userId: "u1", roleConfirmed: true })
    store().next()
    store().next()
    useOnboardingStore.setState({ active: false })

    store().start("player", { userId: "u2", roleConfirmed: true })

    expect(store().stepIndex).toBe(0)
    expect(saved()).toMatchObject({ userId: "u2", stepIndex: 0 })
  })

  it("keeps the step when the role step has been answered since", () => {
    // Saved mid-flow with the role step (Google), back with the role confirmed:
    // "sports" was index 2, is index 1 now, and is still "sports".
    store().start("player", { userId: "u1", roleConfirmed: false })
    store().setRole("player")
    store().next()
    store().next()
    expect(store().currentStep()).toBe("sports")
    useOnboardingStore.setState({ active: false })

    store().start("player", { userId: "u1", roleConfirmed: true })

    expect(store().currentStep()).toBe("sports")
  })

  it("clamps a saved index past the end of the current flow", () => {
    useOnboardingStore.setState({
      saved: { userId: "u1", stepIndex: 9, branch: "other", role: "coach", includeRole: false },
    })

    store().start("coach", { userId: "u1", roleConfirmed: true })

    expect(store().currentStep()).toBe("success")
  })

  it("resumeIndex maps by step id, then clamps", () => {
    const flow = flowForBranch("player", false)
    expect(
      resumeIndex({ userId: "u", stepIndex: 3, branch: "player", role: "player", includeRole: true }, flow),
    ).toBe(2) // "details"
    expect(
      resumeIndex({ userId: "u", stepIndex: 40, branch: "player", role: "player", includeRole: false }, flow),
    ).toBe(4)
  })

  it("is cleared on finish", () => {
    store().start("player", { userId: "u1", roleConfirmed: true })
    store().next()

    store().finish()

    expect(saved()).toBeNull()
  })

  it("is cleared on Skip for now", () => {
    store().start("player", { userId: "u1", roleConfirmed: true })
    store().next()

    store().dismiss()

    expect(saved()).toBeNull()
    expect(store().dismissed).toBe(true)
  })

  it("only the progress is stored, never the drafts", () => {
    store().start("player", { userId: "u1", roleConfirmed: true })
    store().setDraft("identity", { name: "Arjun Nair" })

    expect(localStorage.getItem(ONBOARDING_PROGRESS_KEY)).not.toContain("Arjun")
  })

  it("a broken stored blob is no progress, never a crash", async () => {
    localStorage.setItem(
      ONBOARDING_PROGRESS_KEY,
      JSON.stringify({ state: { saved: { userId: 7, stepIndex: "x" } }, version: 1 }),
    )

    await useOnboardingStore.persist.rehydrate()

    expect(store().saved).toBeNull()
  })
})
