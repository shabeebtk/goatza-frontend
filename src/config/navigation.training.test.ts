/**
 * Training in the nav. What this pins: Training is a player's own (a coach,
 * scout or organization is refused by the server), it lives in the expand
 * sheet's "you" group and never takes a sixth bottom tab, and it points at
 * /training.
 */

import { describe, expect, it } from "vitest"

import { getBottomNav, getDesktopMore, getSheetSections, NAV_CONFIG } from "./navigation"

const ids = (items: readonly { id: string }[]) => items.map((item) => item.id)

describe("Training in the nav", () => {
    it("is offered to a player only", () => {
        const roles = Object.entries(NAV_CONFIG)
            .filter(([, items]) => ids(items).includes("training"))
            .map(([role]) => role)
        expect(roles).toEqual(["player"])
    })

    it("points at /training from the sheet, never the bottom bar", () => {
        const items = NAV_CONFIG.player
        const training = items.find((item) => item.id === "training")
        expect(training?.kind === "link" && training.href).toBe("/training")
        expect(training?.placement).toBe("sheet")
        expect(ids(getBottomNav(items))).not.toContain("training")
        expect(ids(getDesktopMore(items))).toContain("training")
        const you = getSheetSections(items).flatMap((section) => ids(section.items))
        expect(you).toContain("training")
    })

    it.each(["coach", "scout", "org_user"] as const)("is nowhere on %s's nav", (role) => {
        const items = NAV_CONFIG[role]
        expect(ids(getDesktopMore(items))).not.toContain("training")
        for (const section of getSheetSections(items)) {
            expect(ids(section.items)).not.toContain("training")
        }
    })
})
