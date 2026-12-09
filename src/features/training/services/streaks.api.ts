/**
 * Activity streak API (backend: /streaks/me).
 *
 * ONE weekly streak, fed by training sessions AND logged matches: a week
 * counts when the player trained or played a logged match. Any person may read
 * their own; an organization actor is refused, so the call is made as the
 * person (`{ actor: { type: "user" } }`).
 *
 * NOTE ON PATHS: no trailing slash (see training.api.ts).
 */

import api from "@/core/api/axios"

import { streakSchema, type Streak } from "../types"

export const fetchMyStreakApi = async (): Promise<Streak> => {
    const res = await api.get("/streaks/me", { actor: { type: "user" } })
    return streakSchema.parse(res.data.data)
}
