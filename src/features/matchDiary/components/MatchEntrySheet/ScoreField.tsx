"use client"

/**
 * The score's parts: a stepper per side, the result they make as it changes,
 * and the shootout when it is level. Nobody picks Won or Lost any more: the
 * score already says it, and the server works it out the same way.
 *
 * Split into pieces so the match-up block (MatchUpField) can put each stepper
 * under its own team. The rules live here once and nowhere else.
 */

import { Icon } from "@iconify/react"
import { useFormContext, useWatch } from "react-hook-form"

import { scoreResultLabel } from "../../matchDiaryMeta"
import {
    MAX_PENALTIES,
    MAX_SCORE,
    resultFromScore,
    type MatchEntryFormValues,
    type MatchResult,
} from "../../types"
import { FieldError, SwitchRow } from "./fields"
import { isLevel, sanitizeScore, stepScore } from "./formLogic"
import styles from "./MatchEntrySheet.module.css"

type ScoreKey = "team_score" | "opponent_score" | "team_penalties" | "opponent_penalties"

export function ScoreStepper({
    name,
    what,
    value,
    small,
    showName = true,
    disabled,
    onStep,
    onType,
}: {
    /** Whose side: in the buttons' labels, and under the number unless hidden. */
    name: string
    what: "goals" | "penalties"
    value: string
    small?: boolean
    /** Off where the team's name is already printed right above the stepper. */
    showName?: boolean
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
            {showName && !small && <span className={styles.scoreName}>{name}</span>}
        </div>
    )
}

/**
 * The score as the form has it, and the one way to change it. Every stepper and
 * typed number goes through `step` / `type`, so the rules (the first tap fills
 * the blank side with 0, a shootout only on a level score) hold everywhere.
 */
export function useScore() {
    const { control, getValues, setValue } = useFormContext<MatchEntryFormValues>()
    const [teamScore, opponentScore, onPenalties, teamPens, opponentPens] = useWatch({
        control,
        name: [
            "team_score",
            "opponent_score",
            "decided_on_penalties",
            "team_penalties",
            "opponent_penalties",
        ],
    })

    const score = {
        team_score: teamScore,
        opponent_score: opponentScore,
        decided_on_penalties: onPenalties,
        team_penalties: teamPens,
        opponent_penalties: opponentPens,
    }
    const level = isLevel(score)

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

    return {
        ...score,
        result: resultFromScore(score),
        level,
        /** Steppers for the match score; pass the side being changed first. */
        stepGoals: (key: "team_score" | "opponent_score") =>
            step(key, key === "team_score" ? "opponent_score" : "team_score", MAX_SCORE),
        stepPenalties: (key: "team_penalties" | "opponent_penalties") =>
            step(
                key,
                key === "team_penalties" ? "opponent_penalties" : "team_penalties",
                MAX_PENALTIES
            ),
        type,
        setPenalties: (on: boolean) =>
            on ? setValue("decided_on_penalties", true, { shouldDirty: true }) : clearPenalties(),
    }
}

/**
 * WIN 3–1, DRAW, LOSS: what the score makes, as it changes. Always rendered,
 * empty until there is a result: a live region only announces a change.
 */
export function ResultPill({
    result,
    onPenalties,
}: {
    result: MatchResult | null
    onPenalties: boolean
}) {
    return (
        <span role="status" className={styles.resultSlot}>
            {result && (
                <span className={styles.resultPill} data-tone={result}>
                    {scoreResultLabel(result, onPenalties)}
                </span>
            )}
        </span>
    )
}

/** "Decided on penalties?" and the shootout's steppers. Only for a level score. */
export function PenaltiesField({
    team,
    other,
    disabled,
}: {
    /** The names the steppers are labelled with, as the goals steppers are. */
    team: string
    other: string
    disabled: boolean
}) {
    const {
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const score = useScore()
    if (!score.level) return null

    const pensError = errors.team_penalties?.message ?? errors.opponent_penalties?.message
    return (
        <div className={styles.pens} data-field="team_penalties">
            <SwitchRow
                label="Decided on penalties?"
                icon="mdi:bullseye-arrow"
                checked={score.decided_on_penalties}
                disabled={disabled}
                onChange={score.setPenalties}
            />
            {score.decided_on_penalties && (
                <div className={styles.scoreRow}>
                    <ScoreStepper
                        name={team}
                        what="penalties"
                        small
                        value={score.team_penalties}
                        disabled={disabled}
                        onStep={score.stepPenalties("team_penalties")}
                        onType={score.type("team_penalties")}
                    />
                    <span className={styles.scoreDash} aria-hidden="true">
                        –
                    </span>
                    <ScoreStepper
                        name={other}
                        what="penalties"
                        small
                        value={score.opponent_penalties}
                        disabled={disabled}
                        onStep={score.stepPenalties("opponent_penalties")}
                        onType={score.type("opponent_penalties")}
                    />
                </div>
            )}
            {pensError && <FieldError>{pensError}</FieldError>}
        </div>
    )
}
