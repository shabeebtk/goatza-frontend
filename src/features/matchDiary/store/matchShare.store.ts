/**
 * Which share card is open, if any. A store rather than a page's own state,
 * because "Share it" sits on a toast that outlives the page it was shown on.
 * MatchShareHost, in AppShell, draws the sheet.
 */

import { create } from "zustand"

export type MatchShareTarget =
    | { kind: "match"; matchId: string; date: string }
    | { kind: "season"; season: number; sportId?: string }
    /** The player card (/card/player). `milestone` is the moment the Milestone look shows. */
    | { kind: "player"; season: number; sportId?: string; milestone?: string }

type MatchShareState = {
    target: MatchShareTarget | null
    open: (target: MatchShareTarget) => void
    close: () => void
}

export const useMatchShareStore = create<MatchShareState>((set) => ({
    target: null,
    open: (target) => set({ target }),
    close: () => set({ target: null }),
}))
