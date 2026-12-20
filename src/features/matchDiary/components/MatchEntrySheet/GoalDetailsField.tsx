"use client"

/**
 * How each goal went in, one row per goal of "My goals". Everything here is
 * optional: a row left alone is simply not sent.
 */

import { useFormContext, useWatch } from "react-hook-form"

import { GOAL_METHOD_LABELS } from "../../matchDiaryMeta"
import {
    GOAL_METHODS,
    type MatchEntryFormValues,
    type MatchGoalFormValue,
} from "../../types"
import { ChipGroup, FieldError } from "./fields"
import styles from "./MatchEntrySheet.module.css"

const BLANK: MatchGoalFormValue = { method: "", minute: "" }
const METHOD_OPTIONS = GOAL_METHODS.map((method) => ({
    value: method,
    label: GOAL_METHOD_LABELS[method],
}))

export default function GoalDetailsField({
    count,
    disabled,
}: {
    /** How many goals the player scored. */
    count: number
    disabled: boolean
}) {
    const {
        control,
        setValue,
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const goals = useWatch({ control, name: "goals" })

    const change = (index: number, patch: Partial<MatchGoalFormValue>) => {
        // Filled up to the row being touched, so goal 3 can be said before goal 1.
        const next = Array.from(
            { length: Math.max(goals.length, index + 1) },
            (_, row) => goals[row] ?? BLANK
        )
        next[index] = { ...next[index], ...patch }
        setValue("goals", next, { shouldDirty: true, shouldValidate: true })
    }

    const rowErrors = Array.isArray(errors.goals)
        ? (errors.goals as { minute?: { message?: string } }[])
        : []

    return (
        <div className={styles.field} data-field="goals">
            <span className={styles.fieldLabel}>
                How you scored
                <span className={styles.fieldOptional}>optional</span>
            </span>
            {Array.from({ length: count }, (_, index) => {
                const goal = goals[index] ?? BLANK
                const title = count === 1 ? "Your goal" : `Goal ${index + 1}`
                const minuteError = rowErrors[index]?.minute?.message
                return (
                    <div key={index} className={styles.goalRow}>
                        <div className={styles.goalHead}>
                            <span className={styles.statName}>{title}</span>
                            <input
                                className={styles.goalMinute}
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                placeholder="Minute"
                                aria-label={`${title}, minute`}
                                value={goal.minute}
                                disabled={disabled}
                                onChange={(event) =>
                                    change(index, {
                                        minute: event.target.value.replace(/\D/g, "").slice(0, 3),
                                    })
                                }
                            />
                        </div>
                        <ChipGroup
                            label={`${title}, how`}
                            options={METHOD_OPTIONS}
                            value={goal.method}
                            clearable
                            disabled={disabled}
                            onChange={(method) => change(index, { method })}
                        />
                        {goal.minute.trim() && !goal.method && (
                            <p className={styles.fieldHint}>Say how it went in to keep the minute.</p>
                        )}
                        {minuteError && <FieldError>{minuteError}</FieldError>}
                    </div>
                )
            })}
        </div>
    )
}
