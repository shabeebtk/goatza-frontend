/** What the cards say, read from their markup. cardRoutes.test.tsx draws them. */

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { makeMatchCard, makeSeasonCard, PRO_DESIGNS } from "./cardTestData"
import { MatchCard, SeasonCard, type Look } from "./MatchCards"

const LOOKS = PRO_DESIGNS.all.flatMap((design) =>
    ["post", "story"].map((format) => ({ design, format, mark: true }) as Look)
)
/** The text of each element, in order. */
const words = (card: React.ReactElement) =>
    renderToStaticMarkup(card)
        .split(/<[^>]+>/)
        .filter(Boolean)

describe.each(LOOKS)("$design $format", (look) => {
    it("says My team for a match with no team, never the player's name", () => {
        const said = words(<MatchCard card={makeMatchCard({ team: "" })} look={look} />)
        expect(said).toContain("My team")
        // Once, in the footer, where the player belongs.
        expect(said.filter((text) => text.includes("Aravind K"))).toHaveLength(1)
    })

    it("names the team when there is one", () => {
        const said = words(<MatchCard card={makeMatchCard()} look={look} />)
        expect(said).toContain("Kochi United")
        expect(said).not.toContain("My team")
    })

    it("names the player once on the season card too", () => {
        const said = words(<SeasonCard card={makeSeasonCard()} look={look} />)
        expect(said.filter((text) => text.includes("Aravind K"))).toHaveLength(1)
    })
})
