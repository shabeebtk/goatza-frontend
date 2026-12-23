/**
 * The trial card's one status pill. Its own module because BOTH of the card's
 * layouts (the poster and the compact row) draw it from this one rule; it
 * moved here from RecruitmentCard.tsx unchanged.
 *
 * EXACTLY ONE pill, picked in this order. There used to be three separate
 * badges in three positions — "APPLICATIONS CLOSED" top-right on a wide card
 * and bottom-left on a narrow one, DRAFT / ENDED top-left — which is three
 * places to look for one idea.
 *
 * Amber is reserved for the one that changes daily; "Live" is deliberately
 * quiet, because it is the normal state and not an event.
 */
export type PillTone = "draft" | "closing" | "live" | "closed" | "ended"

export type Pill = { label: string; tone: PillTone; dot: boolean }

const CLOSING_SOON_DAYS = 7

export function pickPill(args: {
  isDraft: boolean
  trialOver: boolean
  accepting: boolean
  days: number | null
}): Pill | null {
  const { isDraft, trialOver, accepting, days } = args

  if (isDraft) return { label: "Draft", tone: "draft", dot: false }

  if (accepting && days !== null && days >= 0 && days <= CLOSING_SOON_DAYS) {
    // "0 days left" is not a thing anybody says.
    const label =
      days === 0 ? "Last day" : days === 1 ? "1 day left" : `${days} days left`
    return { label, tone: "closing", dot: true }
  }

  if (accepting) return { label: "Live", tone: "live", dot: true }
  if (!trialOver) return { label: "Closed", tone: "closed", dot: false }
  return { label: "Ended", tone: "ended", dot: false }
}

/** The class name each layout's stylesheet gives a tone (same names in both). */
export const PILL_CLASS: Record<PillTone, string> = {
  draft: "pillDraft",
  closing: "pillClosing",
  live: "pillLive",
  closed: "pillClosed",
  ended: "pillEnded",
}
