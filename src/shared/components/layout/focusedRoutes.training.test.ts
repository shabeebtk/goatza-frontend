/**
 * Training's full-screen steps. What this pins: the live session, setup,
 * logging, building and editing a routine and editing a session hide the
 * phone's tab bar (each has its own sticky footer, and a tab bar under it is a
 * mis-tap), while the training home, history, library and read-only detail
 * pages keep it.
 */

import { describe, expect, it } from "vitest"

import { isFocusedRoute, isTrainingFocusedRoute } from "./focusedRoutes"

describe("isTrainingFocusedRoute", () => {
    it.each([
        "/training/live",
        "/training/setup",
        "/training/log",
        "/training/routines/new",
        "/training/routines/r-123/edit",
        "/training/routines/r-123/edit/",
        "/training/history/s-9/edit",
        "/training/live/anything",
    ])("%s is focused", (path) => {
        expect(isTrainingFocusedRoute(path)).toBe(true)
        expect(isFocusedRoute(path)).toBe(true)
    })

    it.each([
        "/training",
        "/training/history",
        "/training/history/s-9",
        "/training/library",
        "/training/library/ex-1",
        "/training/routines/r-123",
        "/training/routines/r-123/edit/more",
        "/training/livestream",
        "/training/logbook",
        "/settings/training",
    ])("%s is not focused", (path) => {
        expect(isTrainingFocusedRoute(path)).toBe(false)
        expect(isFocusedRoute(path)).toBe(false)
    })
})
