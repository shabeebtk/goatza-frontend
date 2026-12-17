/**
 * Whether Home's "Your pages" card is open, remembered per device.
 *
 * Read through useSyncExternalStore, like FinishProfileCard's "Hide": the
 * server render and the first paint say "collapsed" (the default), the
 * browser answers after, with no effect setting state. The listener set makes
 * a toggle reach every mounted card at once, and the in-memory value keeps
 * the choice for this visit on a phone whose storage refuses the write.
 *
 * Per device, not per user: it is about how much of this screen the card
 * takes, not about whose pages they are.
 */

export const YOUR_PAGES_EXPANDED_KEY = "goatza:home:your-pages-expanded"

let thisVisit: boolean | null = null
const listeners = new Set<() => void>()

export function subscribeYourPagesExpanded(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Collapsed unless they opened it. Storage can throw: unknown is collapsed. */
export function readYourPagesExpanded(): boolean {
  if (thisVisit !== null) return thisVisit
  try {
    return window.localStorage.getItem(YOUR_PAGES_EXPANDED_KEY) === "1"
  } catch {
    return false
  }
}

export function writeYourPagesExpanded(expanded: boolean): void {
  thisVisit = expanded
  try {
    window.localStorage.setItem(YOUR_PAGES_EXPANDED_KEY, expanded ? "1" : "0")
  } catch {
    // Remembered for this visit only (thisVisit above).
  }
  listeners.forEach((listener) => listener())
}

/** For tests: forget this visit's choice. */
export function resetYourPagesExpandedForTests(): void {
  thisVisit = null
}
