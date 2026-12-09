/**
 * Training errors: the server's `data.code` and `data.errors`, read in one place.
 *
 * Codes (backend apps/training/errors.py, a contract: added, never renamed):
 * invalid, not_found, switch_to_personal, players_only, routine_limit,
 * custom_limit, throttled, program_active (409, with `data.active_program`);
 * plus billing's plan_limit / plan_required, which the axios layer already
 * answers with the upgrade sheet.
 *
 * Field errors are keyed by the server's own path: "name", "defaults.seconds",
 * "items[2].seconds", "exercises[1].sets[0].count".
 */

import { isAxiosError } from "axios"

import { getApiErrorMessage } from "@/core/api/getApiErrorMessage"

export const TRAINING_TIMEOUT_MESSAGE =
    "This is taking too long. Check your connection and try again."
export const TRAINING_OFFLINE_MESSAGE = "You're offline. Try again when you're back online."

type ErrorBody = {
    message?: string
    data?: { code?: string; errors?: Record<string, unknown>; active_program?: unknown }
}

const bodyOf = (error: unknown): ErrorBody | undefined =>
    isAxiosError(error) ? (error.response?.data as ErrorBody | undefined) : undefined

/** The server's code, or null (no response, or not a training refusal). */
export const trainingErrorCode = (error: unknown): string | null => {
    const code = bodyOf(error)?.data?.code
    return typeof code === "string" && code ? code : null
}

/** True when axios gave up because of its own `timeout`. */
export const isTrainingTimeout = (error: unknown): boolean =>
    isAxiosError(error) &&
    !error.response &&
    (error.code === "ETIMEDOUT" ||
        (error.code === "ECONNABORTED" && /timeout/i.test(error.message)))

/** True when the request never got an answer (offline, dropped, timed out). */
export const isTrainingNoResponse = (error: unknown): boolean =>
    isAxiosError(error) && !error.response

/** `{ "items[2].seconds": "…" }`, without the catch-all non_field_errors. */
export const trainingFieldErrors = (error: unknown): Record<string, string> => {
    const errors = bodyOf(error)?.data?.errors
    const out: Record<string, string> = {}
    if (!errors || typeof errors !== "object") return out
    for (const [key, value] of Object.entries(errors)) {
        if (key === "non_field_errors") continue
        const text = Array.isArray(value) ? value[0] : value
        if (typeof text === "string" && text.trim()) out[key] = text
    }
    return out
}

/** One sentence for a toast or a banner. */
export const getTrainingErrorMessage = (error: unknown, fallback: string): string => {
    if (isTrainingTimeout(error)) return TRAINING_TIMEOUT_MESSAGE
    if (isTrainingNoResponse(error)) return TRAINING_OFFLINE_MESSAGE
    return getApiErrorMessage(error, fallback)
}

export const isTrainingNotFound = (error: unknown): boolean =>
    isAxiosError(error) && error.response?.status === 404

/** A billing refusal: the upgrade sheet has already opened on its own. */
export const isPlanRefusal = (error: unknown): boolean => {
    const code = trainingErrorCode(error)
    return code === "plan_limit" || code === "plan_required"
}

/**
 * A 409 program_active: the program the player is following, `{id, name}`,
 * so the page can ask "Switch?". Null for anything else.
 */
export const programActiveOf = (error: unknown): { id: string; name: string } | null => {
    if (trainingErrorCode(error) !== "program_active") return null
    const active = bodyOf(error)?.data?.active_program as { id?: unknown; name?: unknown } | undefined
    if (!active || typeof active.id !== "string") return null
    return { id: active.id, name: typeof active.name === "string" ? active.name : "" }
}
