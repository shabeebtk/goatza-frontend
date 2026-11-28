// @vitest-environment jsdom
/**
 * A plan refusal is said once: the upgrade sheet says it, so the error toast its
 * caller raises with the same sentence is left out. Every other toast is as before.
 */

import { useEffect } from "react"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { TOAST_QUIET_MS, useUpgradeSheetStore } from "@/features/plans/store/upgradeSheet.store"
import { planError } from "@/features/plans/testing"
import { ToastProvider, useToast, type ToastContextValue, type ToastOptions } from "./Toast"

vi.mock("@iconify/react", () => ({ Icon: () => null }))

const SENTENCE = "Your plan includes 2 squads."

type Show = ToastContextValue["show"]

/** Hands the provider's `show` to the test, and writes nothing outside itself. */
function Grab({ onReady }: { onReady: (show: Show) => void }) {
  const { show } = useToast()
  useEffect(() => {
    onReady(show)
  }, [onReady, show])
  return null
}

/** Mounts the provider; the toast() it returns calls the `show` it was given. */
function mountToasts() {
  let show: Show | null = null
  render(
    <ToastProvider>
      <Grab
        onReady={(given) => {
          show = given
        }}
      />
    </ToastProvider>
  )
  return (options: ToastOptions) =>
    act(() => {
      if (!show) throw new Error("ToastProvider never handed over show")
      show({ duration: 0, ...options })
    })
}

let toast: ReturnType<typeof mountToasts>

beforeEach(() => {
  vi.useFakeTimers()
  useUpgradeSheetStore.setState({ payload: null, openedAt: 0, sentence: "" })
  toast = mountToasts()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("with the sheet just opened", () => {
  beforeEach(() => {
    act(() => useUpgradeSheetStore.getState().open(planError()))
  })

  it("leaves out the same sentence, as the title or the message", () => {
    toast({ title: SENTENCE, variant: "error" })
    toast({ title: "Couldn't create the squad", message: SENTENCE, variant: "error" })
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("still leaves it out after a quick close", () => {
    act(() => useUpgradeSheetStore.getState().close())
    toast({ title: SENTENCE, variant: "error" })
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("shows any other sentence, and any other kind of toast", () => {
    toast({ title: "Something else went wrong", variant: "error" })
    toast({ title: SENTENCE, variant: "info" })
    expect(screen.getAllByRole("alert")).toHaveLength(2)
  })

  it("shows it again once the sheet is old news", () => {
    act(() => void vi.advanceTimersByTime(TOAST_QUIET_MS + 1))
    toast({ title: SENTENCE, variant: "error" })
    expect(screen.getByText(SENTENCE)).toBeTruthy()
  })
})

it("shows everything when no sheet has opened", () => {
  toast({ title: SENTENCE, variant: "error" })
  toast({ title: "", variant: "error" })
  expect(screen.getAllByRole("alert")).toHaveLength(2)
})
