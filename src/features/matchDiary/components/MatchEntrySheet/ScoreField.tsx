"use client"

/**
 * The score: the one thing a played match has to have, so it is the biggest
 * thing on the form. Two steppers, each over its team's name, and the result
 * they make, as it changes. Nobody picks Won or Lost any more: the score already
 * says it, and the server works it out the same way.
 */

import { Icon } from "@iconify/react"
import { useFormContext, useWatch } from "react-hook-form"

import { scoreResultLabel } from "../../matchDiaryMeta"
import {
    MAX_PENALTIES,
    MAX_SCORE,
    resultFromScore,
    type MatchEntryFormValues,
} from "../../types"
import { FieldError, SwitchRow } from "./fields"
import { isLevel, sanitizeScore, stepScore } from "./formLogic"
import styles from "./MatchEntrySheet.module.css"

type ScoreKey = "team_score" | "opponent_score" | "team_penalties" | "opponent_penalties"

function ScoreStepper({
    name,
    what,
    value,
    small,
    disabled,
    onStep,
    onType,
}: {
    /** Whose side: the visible name under the number. */
    name: string
    what: "goals" | "penalties"
    value: string
    small?: boolean
    disabled: boolean
    onStep: (direction: 1 | -1) => void
    onType: (value: string) => void
}) {
    const suffix = what === "goals" ? "" : ", penalties"
    return (
        <div className={`${styles.score} ${small ? styles.scoreSmall : ""}`}>
            <div className={styles.scoreControls}>
                <button
                    type="button"
                    className={styles.scoreBtn}
                    onClick={() => onStep(-1)}
                    disabled={disabled || value === "0"}
                    aria-label={`One less for ${name}${suffix}`}
                >
                    <Icon icon="mdi:minus" width={18} height={18} aria-hidden="true" />
                </button>
                <input
                    className={styles.scoreInput}
                    // Text, not number: a number input hides what was typed when
                    // it is invalid, and a scroll can change it.
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="–"
                    aria-label={`${name} ${what}`}
                    value={value}
                    disabled={disabled}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => onType(sanitizeScore(event.target.value))}
                />
                <button
                    type="button"
                    className={styles.scoreBtn}
                    onClick={() => onStep(1)}
                    disabled={disabled}
                    aria-label={`One more for ${name}${suffix}`}
                >
                    <Icon icon="mdi:plus" width={18} height={18} aria-hidden="true" />
                </button>
            </div>
            {!small && <span className={styles.scoreName}>{name}</span>}
        </div>
    )
}

export default function ScoreField({
    teamName,
    disabled,
}: {
    /** The chosen team's name, or "" when it wasn't said. */
    teamName: string
    disabled: boolean
}) {
    const {
        control,
        getValues,
        setValue,
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const [teamScore, opponentScore, onPenalties, teamPens, opponentPens, opponent] = useWatch({
        control,
        name: [
            "team_score",
            "opponent_score",
            "decided_on_penalties",
            "team_penalties",
            "opponent_penalties",
            "opponent_name",
        ],
    })

    const score = {
        team_score: teamScore,
        opponent_score: opponentScore,
        decided_on_penalties: onPenalties,
        team_penalties: teamPens,
        opponent_penalties: opponentPens,
    }
    const result = resultFromScore(score)
    const level = isLevel(score)
    const team = teamName || "Your team"
    const other = opponent.trim() || "Opponent"

    const write = (key: ScoreKey, value: string) =>
        setValue(key, value, { shouldDirty: true, shouldValidate: true })

    const clearPenalties = () => {
        setValue("decided_on_penalties", false, { shouldDirty: true })
        setValue("team_penalties", "", { shouldValidate: true })
        setValue("opponent_penalties", "", { shouldValidate: true })
    }

    /** Only a level match has a shootout: one left over goes with the draw. */
    const dropPenaltiesUnlessLevel = () => {
        if (!isLevel(getValues()) && getValues("decided_on_penalties")) clearPenalties()
    }

    const step = (key: ScoreKey, otherKey: ScoreKey, max: number) => (direction: 1 | -1) => {
        const [next, otherNext] = stepScore(getValues(key), getValues(otherKey), direction, max)
        // The other side first: validating this one reads them both.
        write(otherKey, otherNext)
        write(key, next)
        dropPenaltiesUnlessLevel()
    }

    const type = (key: ScoreKey) => (value: string) => {
        write(key, value)
        dropPenaltiesUnlessLevel()
    }

    const error = errors.team_score?.message ?? errors.opponent_score?.message
    const pensError = errors.team_penalties?.message ?? errors.opponent_penalties?.message

    return (
        <div className={styles.scoreBlock} data-field="team_score">
            <div className={styles.scoreHead}>
                <h3 className={styles.statsTitle}>Score</h3>
                <span role="status">
                    {result && (
                        <span className={styles.resultPill} data-tone={result}>
                            {scoreResultLabel(result, level && onPenalties)}
                        </span>
                    )}
                </span>
            </div>

            <div className={styles.scoreRow}>
                <ScoreStepper
                    name={team}
                    what="goals"
                    value={teamScore}
                    disabled={disabled}
                    onStep={step("team_score", "opponent_score", MAX_SCORE)}
                    onType={type("team_score")}
                />
                <span className={styles.scoreDash} aria-hidden="true">
                    –
                </span>
                <ScoreStepper
                    name={other}
                    what="goals"
                    value={opponentScore}
                    disabled={disabled}
                    onStep={step("opponent_score", "team_score", MAX_SCORE)}
                    onType={type("opponent_score")}
                />
            </div>
            {error && <FieldError>{error}</FieldError>}

            {level && (
                <div className={styles.pens} data-field="team_penalties">
                    <SwitchRow
                        label="Decided on penalties?"
                        icon="mdi:bullseye-arrow"
                        checked={onPenalties}
                        disabled={disabled}
                        onChange={(next) =>
                            next
                                ? setValue("decided_on_penalties", true, { shouldDirty: true })
                                : clearPenalties()
                        }
                    />
                    {onPenalties && (
                        <div className={styles.scoreRow}>
                            <ScoreStepper
                                name={team}
                                what="penalties"
                                small
                                value={teamPens}
                                disabled={disabled}
                                onStep={step("team_penalties", "opponent_penalties", MAX_PENALTIES)}
                                onType={type("team_penalties")}
                            />
                            <span className={styles.scoreDash} aria-hidden="true">
                                –
                            </span>
                            <ScoreStepper
                                name={other}
                                what="penalties"
                                small
                                value={opponentPens}
                                disabled={disabled}
                                onStep={step("opponent_penalties", "team_penalties", MAX_PENALTIES)}
                                onType={type("opponent_penalties")}
                            />
                        </div>
                    )}
                    {pensError && <FieldError>{pensError}</FieldError>}
                </div>
            )}
        </div>
    )
}
