"use client"

/**
 * One fixture. The card opens it; "Add result" goes straight to the form, and
 * is only there once there can be a result. A fixture whose day has passed says
 * "Missing result"; one whose result is saved on this phone says so instead.
 */

import { Icon } from "@iconify/react"

import { formatKickoff, formatMatchDay, hasKickedOff, matchCountdown } from "../../matchDates"
import { MATCH_TYPE_LABELS, matchTitle } from "../../matchDiaryMeta"
import type { UpcomingMatch } from "../../types"
import CrestMatchLine from "../TeamCrest/CrestMatchLine"
import styles from "./MatchDiaryPage.module.css"

export default function FixtureCard({
    fixture,
    waiting,
    onOpen,
    onAddResult,
}: {
    fixture: UpcomingMatch
    /** Its result is saved on this phone and not sent yet. */
    waiting: boolean
    onOpen: (fixture: UpcomingMatch) => void
    onAddResult: (fixture: UpcomingMatch) => void
}) {
    const countdown = matchCountdown(fixture.date, fixture.kickoff_time)
    const kickoff = formatKickoff(fixture.kickoff_time)
    const canAddResult =
        fixture.is_overdue || hasKickedOff(fixture.date, fixture.kickoff_time)
    const title = matchTitle(fixture)

    return (
        <li className={styles.fixture} data-overdue={fixture.is_overdue || undefined}>
            <button type="button" className={styles.fixtureMain} onClick={() => onOpen(fixture)}>
                <span className={styles.fixtureWhen}>
                    {formatMatchDay(fixture.date)}
                    {kickoff && ` · ${kickoff}`}
                    {fixture.is_overdue ? (
                        <span className={styles.missing}>
                            {waiting ? "Waiting to send" : "Missing result"}
                        </span>
                    ) : (
                        countdown && <span className={styles.countdown}>{countdown}</span>
                    )}
                </span>
                <CrestMatchLine
                    team={fixture.team_display}
                    opponent={fixture.opponent_name}
                    className={styles.fixtureTitle}
                />
                <span className={styles.cardMeta}>
                    {[
                        fixture.competition_name || MATCH_TYPE_LABELS[fixture.match_type],
                        fixture.venue,
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                </span>
            </button>

            {canAddResult && !waiting && (
                <button
                    type="button"
                    className={styles.addResultBtn}
                    onClick={() => onAddResult(fixture)}
                    aria-label={`Add result, ${title}`}
                >
                    <Icon icon="mdi:plus" width={16} height={16} aria-hidden="true" />
                    Add result
                </button>
            )}
        </li>
    )
}
