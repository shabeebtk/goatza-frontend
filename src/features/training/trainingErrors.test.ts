/**
 * Training errors read in one place. What this pins: the server's
 * `data.code`, field errors keyed by their path (non_field_errors dropped, an
 * array reads as its first message), a timeout and an offline request get
 * their own sentences rather than the server's, a billing refusal is told
 * apart (the upgrade sheet already opened), and a 404 is recognised.
 */

import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios"
import { describe, expect, it } from "vitest"

import {
    getTrainingErrorMessage,
    isPlanRefusal,
    isTrainingNoResponse,
    isTrainingNotFound,
    isTrainingTimeout,
    TRAINING_OFFLINE_MESSAGE,
    TRAINING_TIMEOUT_MESSAGE,
    trainingErrorCode,
    trainingFieldErrors,
} from "./trainingErrors"

const withResponse = (status: number, data: unknown) => {
    const config = { headers: new AxiosHeaders() }
    const response = { status, data, statusText: "", headers: {}, config } as AxiosResponse
    return new AxiosError("Request failed", "ERR_BAD_REQUEST", config, {}, response)
}

const noResponse = (code: string, message = "Network Error") => new AxiosError(message, code)

describe("trainingErrorCode", () => {
    it("reads data.code", () => {
        expect(trainingErrorCode(withResponse(403, { data: { code: "players_only" } }))).toBe("players_only")
    })

    it("is null without a response, without a code, or for a plain Error", () => {
        expect(trainingErrorCode(noResponse("ERR_NETWORK"))).toBeNull()
        expect(trainingErrorCode(withResponse(400, { message: "Bad" }))).toBeNull()
        expect(trainingErrorCode(withResponse(400, { data: { code: "" } }))).toBeNull()
        expect(trainingErrorCode(new Error("x"))).toBeNull()
        expect(trainingErrorCode({ response: { data: { data: { code: "invalid" } } } })).toBeNull()
    })
})

describe("trainingFieldErrors", () => {
    it("keeps each path, drops non_field_errors, takes an array's first message", () => {
        const error = withResponse(400, {
            data: {
                code: "invalid",
                errors: {
                    name: "Give it a name.",
                    "items[2].seconds": ["Too long.", "Second message"],
                    non_field_errors: ["Whole form is wrong."],
                    blank: "   ",
                    numeric: 4,
                },
            },
        })
        expect(trainingFieldErrors(error)).toEqual({
            name: "Give it a name.",
            "items[2].seconds": "Too long.",
        })
    })

    it("is empty when there are no errors", () => {
        expect(trainingFieldErrors(withResponse(400, { data: {} }))).toEqual({})
        expect(trainingFieldErrors(noResponse("ERR_NETWORK"))).toEqual({})
        expect(trainingFieldErrors(undefined)).toEqual({})
    })
})

describe("timeouts and offline", () => {
    it("ETIMEDOUT and an ECONNABORTED timeout are timeouts", () => {
        expect(isTrainingTimeout(noResponse("ETIMEDOUT"))).toBe(true)
        expect(isTrainingTimeout(noResponse("ECONNABORTED", "timeout of 30000ms exceeded"))).toBe(true)
        expect(isTrainingTimeout(noResponse("ECONNABORTED", "Request aborted"))).toBe(false)
        expect(isTrainingTimeout(noResponse("ERR_NETWORK"))).toBe(false)
    })

    it("no response at all is a no-response; a 500 is not", () => {
        expect(isTrainingNoResponse(noResponse("ERR_NETWORK"))).toBe(true)
        expect(isTrainingNoResponse(withResponse(500, {}))).toBe(false)
        expect(isTrainingNoResponse(new Error("x"))).toBe(false)
    })

    it("getTrainingErrorMessage: timeout, then offline, then the server's message, then the fallback", () => {
        expect(getTrainingErrorMessage(noResponse("ETIMEDOUT"), "Could not save")).toBe(TRAINING_TIMEOUT_MESSAGE)
        expect(getTrainingErrorMessage(noResponse("ERR_NETWORK"), "Could not save")).toBe(TRAINING_OFFLINE_MESSAGE)
        expect(getTrainingErrorMessage(withResponse(400, { message: "Name taken." }), "Could not save")).toBe(
            "Name taken."
        )
        expect(getTrainingErrorMessage(withResponse(500, {}), "Could not save")).toBe("Could not save")
        expect(TRAINING_TIMEOUT_MESSAGE).toBe("This is taking too long. Check your connection and try again.")
        expect(TRAINING_OFFLINE_MESSAGE).toBe("You're offline. Try again when you're back online.")
    })
})

describe("isPlanRefusal / isTrainingNotFound", () => {
    it("plan_limit and plan_required are billing refusals; routine_limit is not", () => {
        expect(isPlanRefusal(withResponse(402, { data: { code: "plan_limit" } }))).toBe(true)
        expect(isPlanRefusal(withResponse(403, { data: { code: "plan_required" } }))).toBe(true)
        expect(isPlanRefusal(withResponse(400, { data: { code: "routine_limit" } }))).toBe(false)
        expect(isPlanRefusal(noResponse("ERR_NETWORK"))).toBe(false)
    })

    it("only a 404 response is not-found", () => {
        expect(isTrainingNotFound(withResponse(404, {}))).toBe(true)
        expect(isTrainingNotFound(withResponse(403, {}))).toBe(false)
        expect(isTrainingNotFound(noResponse("ERR_NETWORK"))).toBe(false)
        expect(isTrainingNotFound({ response: { status: 404 } })).toBe(false)
    })
})
