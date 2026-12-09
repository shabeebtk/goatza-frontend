/**
 * Does a catalog row cover a sport? What this pins: the server's rule, an
 * empty `sport_ids` means every sport, and no sport chosen covers everything.
 */

import { describe, expect, it } from "vitest"

import { covers } from "./sports"

describe("covers", () => {
    it("empty or missing sport_ids covers every sport", () => {
        expect(covers([], "football")).toBe(true)
        expect(covers(null, "football")).toBe(true)
        expect(covers(undefined, "cricket")).toBe(true)
    })

    it("no sport chosen covers everything", () => {
        expect(covers(["football"], null)).toBe(true)
        expect(covers(["football"], "")).toBe(true)
    })

    it("otherwise the sport must be listed", () => {
        expect(covers(["football", "futsal"], "futsal")).toBe(true)
        expect(covers(["football"], "cricket")).toBe(false)
    })
})
