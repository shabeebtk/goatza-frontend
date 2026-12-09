// @vitest-environment jsdom
/**
 * useRoutineRoom: may the player make one more routine? Over the plan's
 * limit (below the hard ceiling) opens the upgrade sheet; at the ceiling it
 * says so; with no catalog yet it lets the server decide.
 */

import { renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { useRoutineRoom } from "./useRoutineRoom"

const mocks = vi.hoisted(() => ({
  catalog: undefined as unknown,
  upgrade: vi.fn(),
  toast: vi.fn(),
}))

vi.mock("./useTraining", () => ({ useTrainingCatalog: () => ({ data: mocks.catalog }) }))
vi.mock("./useTrainingUpgrade", () => ({ useTrainingUpgrade: () => mocks.upgrade }))
vi.mock("@/shared/components/ui/Toast/Toast", () => ({ useToast: () => ({ show: mocks.toast }) }))

const withLimits = (limit: number | null, used: number, ceiling = 200) => {
  mocks.catalog = { limits: { routines: { limit, used, ceiling }, history_days: null } }
}

const check = () => renderHook(() => useRoutineRoom()).result.current()

beforeEach(() => {
  mocks.catalog = undefined
  mocks.upgrade.mockReset()
  mocks.toast.mockReset()
})

describe("useRoutineRoom", () => {
  it("lets it through with no catalog yet", () => {
    expect(check()).toBe(true)
  })

  it("lets it through under the limit", () => {
    withLimits(3, 2)
    expect(check()).toBe(true)
    withLimits(null, 50)
    expect(check()).toBe(true)
    expect(mocks.upgrade).not.toHaveBeenCalled()
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it("opens the upgrade sheet at the plan's limit", () => {
    withLimits(3, 3)
    expect(check()).toBe(false)
    expect(mocks.upgrade).toHaveBeenCalledWith("routines")
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it("says so at the ceiling, where upgrading wouldn't help", () => {
    withLimits(null, 200)
    expect(check()).toBe(false)
    expect(mocks.toast).toHaveBeenCalledWith({ title: "You can have up to 200 routines.", variant: "info" })

    mocks.toast.mockReset()
    withLimits(200, 200)
    expect(check()).toBe(false)
    expect(mocks.upgrade).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith({ title: "You can have up to 200 routines.", variant: "info" })
  })
})
