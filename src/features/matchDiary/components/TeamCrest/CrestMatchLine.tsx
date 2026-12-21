/**
 * "⛨ My team  vs  ⛨ Opponent" on one line, with small crests: the Up next rows
 * on the diary page and the profile. Each name shrinks to an ellipsis rather
 * than wrapping under its crest, so the row keeps its height at 360px.
 *
 * Reads as "Kochi United vs Riverside FC": the crests are aria-hidden.
 */

import TeamCrest from "./TeamCrest"
import styles from "./TeamCrest.module.css"

export default function CrestMatchLine({
    team,
    opponent,
    className,
}: {
    /** The player's team as shown (team_display), "" when not said. */
    team: string
    opponent: string
    className?: string
}) {
    const mine = team.trim()
    const other = opponent.trim()
    return (
        <span className={`${styles.line} ${className ?? ""}`}>
            <span className={styles.lineSide}>
                <TeamCrest name={mine} side="mine" size="sm" />
                <span className={styles.lineName} title={mine || undefined}>
                    {mine || "My team"}
                </span>
            </span>{" "}
            <span className={styles.lineVs}>vs</span>{" "}
            <span className={styles.lineSide}>
                <TeamCrest name={other} side="opponent" size="sm" />
                <span className={styles.lineName} title={other || undefined}>
                    {other || "Opponent"}
                </span>
            </span>
        </span>
    )
}
