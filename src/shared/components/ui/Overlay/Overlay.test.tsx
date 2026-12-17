// @vitest-environment jsdom

/**
 * The overlay layer — the contract every modal, sheet and menu now leans on.
 *
 *   1. Closing is not unmounting. When the owner says "gone" the content stays
 *      in the DOM while its exit plays, knows it is exiting
 *      (useOverlayExiting), and only then unmounts, once, telling the
 *      presence it has finished. Reduced motion shortens the exit; it must
 *      not stop the unmount.
 *   2. useBackToClose inside a presence: a back press closes the overlay
 *      ONCE. While the exit plays the overlay is already closed, so another
 *      close (a second tap, an Esc) does nothing and pops nothing more.
 *   3. A close that does not go through back (the owner simply stops
 *      rendering it) gives the history entry up as the exit starts, and the
 *      next open pushes a fresh one.
 *
 * jsdom keeps ONE history for the whole file; every test starts on a marked
 * page-level entry so a pop too many shows up as leaving it.
 */

import { useState } from "react"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useReducedMotion } from "motion/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { OVERLAY_STATE_KEY, useBackToClose } from "@/shared/hooks/useBackToClose"
import {
  BackdropTransition,
  OverlayPresence,
  SheetTransition,
  useOverlayExiting,
} from "./Overlay"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

// ── matchMedia ───────────────────────────────────────────────
// jsdom has none. motion reads "(prefers-reduced-motion)" once and then only
// listens for changes, so reduced motion is switched on by firing the change
// at the listeners it registered, not by swapping the stub.

let reduced = false
const reducedMotionListeners = new Set<() => void>()

function stubMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const isReducedQuery = query.includes("prefers-reduced-motion")
      return {
        get matches() {
          return isReducedQuery ? reduced : false
        },
        media: query,
        addEventListener: (_type: string, listener: () => void) => {
          if (isReducedQuery) reducedMotionListeners.add(listener)
        },
        removeEventListener: (_type: string, listener: () => void) => {
          reducedMotionListeners.delete(listener)
        },
        addListener: () => {},
        removeListener: () => {},
      }
    },
  })
}

function setReducedMotion(value: boolean) {
  reduced = value
  reducedMotionListeners.forEach((listener) => listener())
}

stubMatchMedia()

// ── Fixtures ─────────────────────────────────────────────────

const PAGE = { marker: "page" }

const depth = () =>
  (window.history.state?.[OVERLAY_STATE_KEY]?.depth as number | undefined) ?? 0
const dialog = () => screen.queryByRole("dialog")

/** A sheet the way the app builds one: backdrop, panel, the history hook. */
function Sheet({ onClose }: { onClose: () => void }) {
  const exiting = useOverlayExiting()
  const prefersReduced = useReducedMotion() === true
  const { requestClose } = useBackToClose(onClose)

  return (
    <BackdropTransition>
      <SheetTransition
        role="dialog"
        aria-label="Sheet"
        data-exiting={String(exiting)}
        data-reduced={String(prefersReduced)}
      >
        <button type="button" onClick={requestClose}>
          Close
        </button>
      </SheetTransition>
    </BackdropTransition>
  )
}

/** `open` from the test, the way a parent's prop flips. */
function Controlled({
  open,
  onClose = () => {},
  onExitComplete,
}: {
  open: boolean
  onClose?: () => void
  onExitComplete?: () => void
}) {
  return (
    <OverlayPresence onExitComplete={onExitComplete}>
      {open && <Sheet key="sheet" onClose={onClose} />}
    </OverlayPresence>
  )
}

/** `open` in state, closed by the sheet's own close callback. */
function Stateful({ onClose, onExitComplete }: { onClose: () => void; onExitComplete?: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <OverlayPresence onExitComplete={onExitComplete}>
      {open && (
        <Sheet
          key="sheet"
          onClose={() => {
            onClose()
            setOpen(false)
          }}
        />
      )}
    </OverlayPresence>
  )
}

beforeEach(() => {
  setReducedMotion(false)
  window.history.replaceState(PAGE, "")
})

afterEach(async () => {
  cleanup()
  // Let a pop still in flight, or an orphan check, land before the next test.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30))
  })
  window.history.replaceState(null, "")
})

// ── Presence ─────────────────────────────────────────────────

describe("OverlayPresence", () => {
  it("keeps the content mounted through its exit, then unmounts it and says so once", async () => {
    const onExitComplete = vi.fn()
    const { rerender } = render(<Controlled open onExitComplete={onExitComplete} />)
    expect(dialog()?.getAttribute("data-exiting")).toBe("false")

    rerender(<Controlled open={false} onExitComplete={onExitComplete} />)

    // Closed, but still on screen, and it knows it is leaving.
    expect(dialog()).toBeTruthy()
    expect(dialog()?.getAttribute("data-exiting")).toBe("true")
    expect(onExitComplete).not.toHaveBeenCalled()

    // AnimatePresence calls onExitComplete from its own commit, a beat after
    // the node leaves the DOM; under load that beat is visible, so wait for both.
    await waitFor(() => {
      expect(dialog()).toBeNull()
      expect(onExitComplete).toHaveBeenCalledTimes(1)
    })

    // Nothing more comes of it later.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(onExitComplete).toHaveBeenCalledTimes(1)
  })

  it("still unmounts under reduced motion", async () => {
    setReducedMotion(true)
    const onExitComplete = vi.fn()
    const { rerender } = render(<Controlled open onExitComplete={onExitComplete} />)
    // The precondition: motion really is reading reduced motion here.
    expect(dialog()?.getAttribute("data-reduced")).toBe("true")

    rerender(<Controlled open={false} onExitComplete={onExitComplete} />)

    await waitFor(() => {
      expect(dialog()).toBeNull()
      expect(onExitComplete).toHaveBeenCalledTimes(1)
    })
  })

  it("brings the same content back when it re-opens mid-exit", async () => {
    const { rerender } = render(<Controlled open />)
    const first = dialog()

    rerender(<Controlled open={false} />)
    expect(dialog()?.getAttribute("data-exiting")).toBe("true")
    rerender(<Controlled open />)

    expect(dialog()).toBe(first)
    expect(dialog()?.getAttribute("data-exiting")).toBe("false")
    // And it stays.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    expect(dialog()).toBe(first)
    // The same entry it had: nothing popped, nothing pushed twice.
    expect(depth()).toBe(1)
  })
})

// ── With useBackToClose ──────────────────────────────────────

describe("an overlay closed by the back button", () => {
  it("closes once, exits, unmounts, and pops nothing more", async () => {
    const onClose = vi.fn()
    const onExitComplete = vi.fn()
    render(<Stateful onClose={onClose} onExitComplete={onExitComplete} />)
    expect(depth()).toBe(1)

    act(() => window.history.back())

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    // The exit is playing: still there, already closed, the entry consumed.
    await waitFor(() => expect(dialog()?.getAttribute("data-exiting")).toBe("true"))
    expect(depth()).toBe(0)

    // A second close during the exit — a tap on the fading sheet's button —
    // is a no-op: no second callback, no second pop.
    fireEvent.click(screen.getByRole("button", { name: "Close" }))

    await waitFor(() => {
      expect(dialog()).toBeNull()
      expect(onExitComplete).toHaveBeenCalledTimes(1)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    // Still on the page's own entry: one back, one entry.
    expect(window.history.state).toEqual(PAGE)
  })
})

describe("an overlay its owner stops rendering", () => {
  it("gives its entry up as the exit starts, and pushes a fresh one when it opens again", async () => {
    const onClose = vi.fn()
    const { rerender } = render(<Controlled open onClose={onClose} />)
    expect(depth()).toBe(1)

    // No back press: the owner just closes it (a task removed, a save done).
    rerender(<Controlled open={false} onClose={onClose} />)

    // The entry would otherwise be a dead one: back would seem to do nothing.
    await waitFor(() => expect(window.history.state).toEqual(PAGE))
    await waitFor(() => expect(dialog()).toBeNull())
    expect(onClose).not.toHaveBeenCalled()

    rerender(<Controlled open onClose={onClose} />)
    expect(depth()).toBe(1)

    act(() => window.history.back())
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(window.history.state).toEqual(PAGE)
  })
})
