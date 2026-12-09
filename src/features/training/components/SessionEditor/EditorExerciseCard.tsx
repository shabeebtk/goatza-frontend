"use client"

/**
 * One exercise in the session editor: its set table (like the live screen's
 * columns, without timers or ticks: every row here is saved), add / remove a
 * set, remove the exercise. A deleted exercise shows "Removed" and can only be
 * taken out.
 */

import type { CSSProperties } from "react"
import { Icon } from "@iconify/react"

import type { Catalog, SetField, TargetField, Units } from "../../types"
import { fieldInputMode, fieldUnit, measureFields, toInputText } from "../../utils/fieldInput"
import { COLUMN_LABEL } from "../../utils/measures"
import { columnsFor, setLabels, type DraftErrors, type EditorExercise } from "./sessionDraft"
import styles from "./SessionEditor.module.css"

export const editorFieldId = (key: string) => `se-${key.replace(/[[\].]/g, "-")}`

const isTargetField = (field: SetField): field is TargetField =>
    field === "reps" || field === "seconds" || field === "count" || field === "distance_m" || field === "attempts" || field === "weight_kg"

export default function EditorExerciseCard({
    exercise,
    index,
    catalog,
    units,
    errors,
    onValue,
    onAddSet,
    onRemoveSet,
    onRemove,
}: {
    exercise: EditorExercise
    index: number
    catalog: Catalog | undefined
    units: Units
    errors: DraftErrors
    onValue: (setKey: string, field: SetField, text: string) => void
    onAddSet: () => void
    onRemoveSet: (setKey: string) => void
    onRemove: () => void
}) {
    const prefix = `exercises[${index}]`
    const columns = columnsFor(catalog, exercise.measure)
    const rules = measureFields(catalog, exercise.measure)
    const exerciseError = errors[`${prefix}.exercise_id`] ?? errors[`${prefix}.sets`] ?? errors[`${prefix}.notes`]
    const labels = setLabels(exercise.sets, exercise.perSide)

    return (
        <article
            className={styles.exercise}
            id={editorFieldId(prefix)}
            tabIndex={-1}
            aria-labelledby={`${editorFieldId(prefix)}-name`}
            data-invalid={exerciseError ? "" : undefined}
        >
            <div className={styles.exerciseHead}>
                <h3 id={`${editorFieldId(prefix)}-name`} className={styles.exerciseName}>
                    {exercise.name}
                </h3>
                {!exercise.available && <span className={styles.removedTag}>Removed</span>}
                <button
                    type="button"
                    className={styles.iconBtn}
                    data-tone="danger"
                    aria-label={`Remove ${exercise.name}`}
                    onClick={onRemove}
                >
                    <Icon icon="mdi:close" width={20} height={20} />
                </button>
            </div>

            {exerciseError && (
                <p id={editorFieldId(`${prefix}.exercise_id`)} className={styles.error} role="alert">
                    {exerciseError}
                </p>
            )}

            {exercise.available && (
                <>
                    <div
                        className={styles.setTable}
                        role="table"
                        aria-label={`${exercise.name} sets`}
                        style={{ "--cols": columns.length } as CSSProperties}
                    >
                        <div className={styles.setHead} role="row">
                            <span role="columnheader" className={styles.setNoHead}>
                                Set
                            </span>
                            {columns.map((field) => {
                                const unit = fieldUnit(field, units)
                                return (
                                    <span key={field} role="columnheader">
                                        {COLUMN_LABEL[field]}
                                        {unit ? ` (${unit})` : ""}
                                    </span>
                                )
                            })}
                            <span role="columnheader" className={styles.visuallyHidden}>
                                Remove
                            </span>
                        </div>
                        {exercise.sets.map((set, setIndex) => {
                            const { label: setLabel, name: setName } = labels[setIndex]
                            return (
                                <div key={set.key} className={styles.setRow} role="row">
                                    <span role="cell" className={styles.setNo} aria-label={setName}>
                                        {setLabel}
                                    </span>
                                    {columns.map((field) => {
                                        const errorKey = `${prefix}.sets[${setIndex}].${field}`
                                        const error = errors[errorKey]
                                        const id = editorFieldId(errorKey)
                                        const target = isTargetField(field) ? set.target?.[field] : undefined
                                        return (
                                            <span key={field} role="cell" className={styles.cell}>
                                                <input
                                                    id={id}
                                                    className={styles.input}
                                                    data-size="number"
                                                    inputMode={fieldInputMode(field, rules[field], units)}
                                                    autoComplete="off"
                                                    value={set.values[field] ?? ""}
                                                    placeholder={target != null ? toInputText(field, target, units) : ""}
                                                    aria-label={`${setName}, ${COLUMN_LABEL[field]}`}
                                                    aria-invalid={error ? true : undefined}
                                                    aria-describedby={error ? `${id}-error` : undefined}
                                                    onChange={(event) => onValue(set.key, field, event.target.value)}
                                                />
                                                {error && (
                                                    <span id={`${id}-error`} className={styles.cellError}>
                                                        {error}
                                                    </span>
                                                )}
                                            </span>
                                        )
                                    })}
                                    <span role="cell">
                                        <button
                                            type="button"
                                            className={styles.iconBtn}
                                            aria-label={`Remove ${setName.toLowerCase()}`}
                                            disabled={exercise.sets.length <= 1}
                                            onClick={() => onRemoveSet(set.key)}
                                        >
                                            <Icon icon="mdi:minus-circle-outline" width={20} height={20} />
                                        </button>
                                    </span>
                                </div>
                            )
                        })}
                    </div>
                    <button type="button" className={styles.addSet} onClick={onAddSet}>
                        <Icon icon="mdi:plus" width={18} height={18} aria-hidden="true" />
                        Add set
                    </button>
                </>
            )}
        </article>
    )
}
