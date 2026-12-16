/**
 * "Finish your profile" on Home: six things that make a player findable,
 * each read from data the app already loads for its own screens — no new
 * endpoint, and nothing here is a score the server keeps.
 *
 * Pure, so the card is only wiring and the rules are testable on their own.
 */

export type ChecklistKey =
  | "photo"
  | "about"
  | "career"
  | "highlight"
  | "training"
  | "match"

export type ChecklistItem = {
  key: ChecklistKey
  label: string
  href: string
  done: boolean
}

export type ChecklistFacts = {
  username: string
  profilePhoto: string | null | undefined
  headline: string | null | undefined
  about: string | null | undefined
  careerCount: number
  highlightCount: number
  /** Any session in the training home's recent list. */
  hasTraining: boolean
  matchCount: number
}

const filled = (value: string | null | undefined) => Boolean(value && value.trim())

export function profileChecklist(facts: ChecklistFacts): ChecklistItem[] {
  // The profile page is where the photo, the about and the career are edited.
  const profile = `/profile/${facts.username}`
  return [
    { key: "photo", label: "Add a profile photo", href: profile, done: filled(facts.profilePhoto) },
    {
      key: "about",
      label: "Write a headline or about",
      href: profile,
      done: filled(facts.headline) || filled(facts.about),
    },
    { key: "career", label: "Add a club to your career", href: profile, done: facts.careerCount > 0 },
    {
      key: "highlight",
      label: "Upload a highlight",
      href: "/highlights/manage",
      done: facts.highlightCount > 0,
    },
    { key: "training", label: "Log your first training", href: "/training", done: facts.hasTraining },
    { key: "match", label: "Log your first match", href: "/matches", done: facts.matchCount > 0 },
  ]
}

// ── "Hide", per user ────────────────────────────────────────────
//
// Read through useSyncExternalStore (the card's server render and first paint
// say "hidden", the browser answers after), so these keep a listener set: a
// tap on Hide tells every mounted card at once. Hidden-this-visit is also
// kept in memory, for a phone whose storage refuses the write.

/** Per user id: another account on the same phone still sees its own card. */
export const finishProfileHiddenKey = (userId: string) =>
  `goatza:home:finish-profile-hidden:${userId}`

const hiddenThisVisit = new Set<string>()
const listeners = new Set<() => void>()

export function subscribeFinishProfileHidden(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Storage can throw (Safari private mode, a full quota): unknown is "shown". */
export function readFinishProfileHidden(userId: string): boolean {
  if (hiddenThisVisit.has(userId)) return true
  try {
    return window.localStorage.getItem(finishProfileHiddenKey(userId)) === "1"
  } catch {
    return false
  }
}

export function writeFinishProfileHidden(userId: string): void {
  hiddenThisVisit.add(userId)
  try {
    window.localStorage.setItem(finishProfileHiddenKey(userId), "1")
  } catch {
    // Hidden for this visit only (hiddenThisVisit above).
  }
  listeners.forEach((listener) => listener())
}

/** For tests: forget this visit's hides. */
export function resetFinishProfileHiddenForTests(): void {
  hiddenThisVisit.clear()
}
