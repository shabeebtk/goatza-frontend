/**
 * Fixtures for the scouting tests, in the shapes apps/scouting really answers
 * with. Not imported by the app.
 */

import type { ScoutingOverview, WatchlistEntry } from "./types"

export function scoutEntry(overrides: Partial<WatchlistEntry> = {}): WatchlistEntry {
  const id = overrides.id ?? "entry-1"
  return {
    id,
    list_id: "list-default",
    added_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
    rating: null,
    stage: "watching",
    tags: [],
    note: "",
    player: {
      id: `player-${id}`,
      username: `player_${id.replace(/\W/g, "")}`,
      name: `Player ${id}`,
      profile_photo: "",
      headline: "",
      role: "player",
      city: "Kochi",
      primary_sport: "Football",
      primary_position: "Midfielder",
      age_group: "U17",
      is_pro: false,
    },
    ...overrides,
  }
}

export function scoutOverview(overrides: Partial<ScoutingOverview> = {}): ScoutingOverview {
  return {
    lists: [
      { id: "list-default", name: "My watchlist", is_default: true, order: 0, count: 2 },
    ],
    total_players: 2,
    limit: 25,
    pro: false,
    stages: [
      { key: "watching", label: "Watching" },
      { key: "contacted", label: "Contacted" },
      { key: "trial", label: "Trial" },
      { key: "signed", label: "Signed" },
      { key: "passed", label: "Passed" },
    ],
    tags: ["Pacy", "Left foot"],
    ...overrides,
  }
}

/** A Pro overview with two lists and no plan limit. */
export function proOverview(overrides: Partial<ScoutingOverview> = {}): ScoutingOverview {
  return scoutOverview({
    pro: true,
    limit: null,
    lists: [
      { id: "list-default", name: "My watchlist", is_default: true, order: 0, count: 4 },
      { id: "list-u17", name: "U17 strikers", is_default: false, order: 1, count: 1 },
    ],
    ...overrides,
  })
}

/** The axios answer an endpoint gives. */
export const ok = (data: unknown, status = 200) => ({ status, data: { success: true, message: "", data } })
