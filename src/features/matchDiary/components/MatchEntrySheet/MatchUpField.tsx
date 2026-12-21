"use client"

/**
 * The match-up: the player's team on the left, the opponent on the right, each
 * with its crest, and the score under them. It is how a match reads on a
 * scoreboard, so it is how the log sheet asks for it. A tap on either name
 * opens a picker sheet (TeamPickers); the steppers are ScoreField's.
 *
 * Three shapes:
 *  - a played match in a sport with a score: names, steppers, the result pill;
 *  - a fixture: names and "VS" only;
 *  - a sport with no score (cricket): names and "VS", with the form's Won /
 *    Drawn / Lost picker right under the card.
 *
 * One grid, not two columns: the steppers sit in one row, so a two-line name on
 * one side cannot push its stepper below the other side's.
 */

import { useRef } from "react"
import { Icon } from "@iconify/react"
import { useFormContext, useWatch } from "react-hook-form"

import { VENUE_TYPE_LABELS } from "../../matchDiaryMeta"
import type { MatchEntryFormValues } from "../../types"
import TeamCrest from "../TeamCrest/TeamCrest"
import type { TeamChoice } from "./diaryHints"
import { FieldError } from "./fields"
import { PenaltiesField, ResultPill, ScoreStepper, useScore } from "./ScoreField"
import { OpponentPickerSheet, TeamPickerSheet, usePicker } from "./TeamPickers"
import styles from "./MatchEntrySheet.module.css"

/** The card's anchor: a failed save on any name or score scrolls here. */
export const MATCH_UP_FIELD = "match_up"

export default function MatchUpField({
    teams,
    teamLabel,
    opponents,
    isFixture,
    scored,
    disabled,
}: {
    /** teamChoices(): career clubs and recent typed teams. */
    teams: TeamChoice[]
    /** The picked club's name or the typed team, "" when not said. */
    teamLabel: string
    /** Opponents played before (hints.opponents). */
    opponents: string[]
    isFixture: boolean
    /** The sport keeps a score. */
    scored: boolean
    disabled: boolean
}) {
    const {
        control,
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const [opponentName, venueType] = useWatch({ control, name: ["opponent_name", "venue_type"] })
    const score = useScore()
    const teamButton = useRef<HTMLButtonElement | null>(null)
    const opponentButton = useRef<HTMLButtonElement | null>(null)
    const teamPicker = usePicker(teamButton)
    const opponentPicker = usePicker(opponentButton)

    const showScore = !isFixture && scored
    const opponentLabel = opponentName.trim()
    // The steppers' labels, word for word what they were before the block:
    // "One more for Your team", "One more for Opponent".
    const team = teamLabel || "Your team"
    const other = opponentLabel || "Opponent"

    // Each message under the side it is about. The score's two halves usually
    // fail together with one sentence, which then shows once, on the left.
    const teamScoreError = showScore ? errors.team_score?.message : undefined
    const opponentScoreError =
        showScore && !teamScoreError ? errors.opponent_score?.message : undefined
    const leftErrors = [errors.team_name?.message ?? errors.career_entry?.message, teamScoreError]
    const rightErrors = [errors.opponent_name?.message, opponentScoreError]
    const hasErrors = [...leftErrors, ...rightErrors].some(Boolean)

    return (
        <div className={styles.matchUpWrap}>
            <div
                className={styles.matchUp}
                data-field={MATCH_UP_FIELD}
                role="group"
                aria-label="Teams and score"
            >
                <TeamCrest name={teamLabel} side="mine" className={styles.muCrestMine} />
                <div className={styles.muNameMine}>
                    <button
                        ref={teamButton}
                        type="button"
                        className={styles.muName}
                        data-empty={!teamLabel || undefined}
                        aria-haspopup="dialog"
                        aria-label={teamLabel ? `Your team, ${teamLabel}` : "Choose your team"}
                        title={teamLabel || undefined}
                        disabled={disabled}
                        onClick={teamPicker.show}
                    >
                        <span className={styles.muNameText}>{teamLabel || "My team"}</span>
                        <Icon
                            icon="mdi:chevron-down"
                            width={16}
                            height={16}
                            className={styles.muChevron}
                            aria-hidden="true"
                        />
                    </button>
                    {venueType && (
                        <span className={styles.muVenue}>{VENUE_TYPE_LABELS[venueType]}</span>
                    )}
                </div>
                {showScore && (
                    <div className={styles.muScoreMine}>
                        <ScoreStepper
                            name={team}
                            what="goals"
                            showName={false}
                            value={score.team_score}
                            disabled={disabled}
                            onStep={score.stepGoals("team_score")}
                            onType={score.type("team_score")}
                        />
                    </div>
                )}

                <span className={styles.muVs} aria-hidden="true">
                    VS
                </span>

                <TeamCrest name={opponentLabel} side="opponent" className={styles.muCrestOpp} />
                <div className={styles.muNameOpp}>
                    <button
                        ref={opponentButton}
                        type="button"
                        className={styles.muName}
                        data-empty={!opponentLabel || undefined}
                        aria-haspopup="dialog"
                        aria-label={opponentLabel ? `Opponent, ${opponentLabel}` : "Add opponent"}
                        title={opponentLabel || undefined}
                        disabled={disabled}
                        onClick={opponentPicker.show}
                    >
                        <span className={styles.muNameText}>{opponentLabel || "Add opponent"}</span>
                        <Icon
                            icon="mdi:chevron-down"
                            width={16}
                            height={16}
                            className={styles.muChevron}
                            aria-hidden="true"
                        />
                    </button>
                </div>
                {showScore && (
                    <div className={styles.muScoreOpp}>
                        <ScoreStepper
                            name={other}
                            what="goals"
                            showName={false}
                            value={score.opponent_score}
                            disabled={disabled}
                            onStep={score.stepGoals("opponent_score")}
                            onType={score.type("opponent_score")}
                        />
                    </div>
                )}
            </div>

            {hasErrors && (
                <div className={styles.muErrors}>
                    <div>
                        {leftErrors.filter(Boolean).map((message) => (
                            <FieldError key={message}>{message}</FieldError>
                        ))}
                    </div>
                    <div>
                        {rightErrors.filter(Boolean).map((message) => (
                            <FieldError key={message}>{message}</FieldError>
                        ))}
                    </div>
                </div>
            )}

            {showScore && (
                <div className={styles.muFoot}>
                    <ResultPill
                        result={score.result}
                        onPenalties={score.level && score.decided_on_penalties}
                    />
                    <PenaltiesField team={team} other={other} disabled={disabled} />
                </div>
            )}

            <TeamPickerSheet open={teamPicker.open} close={teamPicker.close} teams={teams} />
            <OpponentPickerSheet
                open={opponentPicker.open}
                close={opponentPicker.close}
                names={opponents}
            />
        </div>
    )
}
