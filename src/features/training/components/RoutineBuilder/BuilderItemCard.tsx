"use client"

/**
 * One item in the routine builder: the exercise, sets, its targets in the
 * player's units (required ones marked), rest, notes, "Link with next" for a
 * circuit, ↑ / ↓ and remove.
 */

import { Icon } from "@iconify/react"

import type { Catalog, TargetField, Units } from "../../types"
import { DEFAULT_CATEGORY_ICON } from "../../utils/catalogLabels"
import { fieldInputMode, fieldUnit, measureFields, requiredTargets } from "../../utils/fieldInput"
import { formatDuration } from "../../utils/format"
import { COLUMN_LABEL } from "../../utils/measures"
import { SingleChips, Stepper } from "../Controls/Controls"
import { BUILDER_LIMITS, REST_OPTIONS, targetFieldsFor, type DraftErrors, type DraftItem } from "./builderDraft"
import styles from "./RoutineBuilder.module.css"

const TARGET_LABEL: Partial<Record<TargetField, string>> = {
    attempts: "Attempts",
}

export default function BuilderItemCard({
    item,
    index,
    count,
    inCircuit,
    catalog,
    units,
    errors,
    fieldId,
    onChange,
    onMove,
    onRemove,
}: {
    item: DraftItem
    index: number
    count: number
    inCircuit: boolean
    catalog: Catalog | undefined
    units: Units
    errors: DraftErrors
    fieldId: (key: string) => string
    onChange: (patch: Partial<DraftItem>) => void
    onMove: (delta: -1 | 1) => void
    onRemove: () => void
}) {
    const { exercise } = item
    const fields = targetFieldsFor(catalog, exercise.measure)
    const rules = measureFields(catalog, exercise.measure)
    const required = requiredTargets(catalog, exercise.measure)
    const icon = catalog?.categories.find((row) => row.key === exercise.categoryKey)?.icon || DEFAULT_CATEGORY_ICON
    const itemError = Object.entries(errors).find(
        ([key]) => key.startsWith(`items[${index}].`) && !fields.some((field) => key === `items[${index}].${field}`) && key !== `items[${index}].notes`
    )?.[1]
    const isLast = index === count - 1

    return (
        <li className={styles.itemWrap} data-circuit={inCircuit ? "" : undefined}>
            <div className={styles.itemCard} id={fieldId(`items[${index}]`)} tabIndex={-1}>
                <div className={styles.itemTop}>
                    <span className={styles.thumb} aria-hidden="true">
                        {exercise.thumbUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={exercise.thumbUrl} alt="" width={48} height={48} loading="lazy" decoding="async" />
                        ) : (
                            <Icon icon={icon} width={22} height={22} />
                        )}
                    </span>
                    <div className={styles.itemName}>
                        <span>{exercise.name}</span>
                        {!exercise.available && <span className={styles.removed}>Removed</span>}
                        {exercise.perSide && <span className={styles.hint}>Each side</span>}
                    </div>
                    <div className={styles.itemTools}>
                        <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Move ${exercise.name} up`}
                            disabled={index === 0}
                            onClick={() => onMove(-1)}
                        >
                            <Icon icon="mdi:arrow-up" width={20} height={20} />
                        </button>
                        <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Move ${exercise.name} down`}
                            disabled={isLast}
                            onClick={() => onMove(1)}
                        >
                            <Icon icon="mdi:arrow-down" width={20} height={20} />
                        </button>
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
                </div>

                {itemError && (
                    <p className={styles.error} role="alert">
                        {itemError}
                    </p>
                )}

                <div className={styles.itemGrid}>
                    <div className={styles.field}>
                        <span className={styles.label}>{inCircuit ? "Rounds" : "Sets"}</span>
                        <Stepper
                            label={`${inCircuit ? "Rounds" : "Sets"} for ${exercise.name}`}
                            value={item.sets}
                            min={BUILDER_LIMITS.setsMin}
                            max={BUILDER_LIMITS.setsMax}
                            onChange={(sets) => onChange({ sets })}
                        />
                    </div>
                    {fields.map((field) => {
                        const key = `items[${index}].${field}`
                        const id = fieldId(key)
                        const unit = fieldUnit(field, units)
                        const isRequired = required.includes(field)
                        return (
                            <label key={field} className={styles.field} htmlFor={id}>
                                <span className={styles.label}>
                                    {TARGET_LABEL[field] ?? COLUMN_LABEL[field]}
                                    {unit ? ` (${unit})` : ""}
                                    {isRequired && (
                                        <span className={styles.req} aria-hidden="true">
                                            {" "}*
                                        </span>
                                    )}
                                </span>
                                <input
                                    id={id}
                                    className={styles.input}
                                    data-size="number"
                                    inputMode={fieldInputMode(field, rules[field], units)}
                                    enterKeyHint="next"
                                    value={item.targets[field] ?? ""}
                                    required={isRequired}
                                    aria-invalid={errors[key] ? true : undefined}
                                    aria-describedby={errors[key] ? `${id}-error` : undefined}
                                    onChange={(event) => onChange({ targets: { ...item.targets, [field]: event.target.value } })}
                                />
                                {errors[key] && (
                                    <span id={`${id}-error`} className={styles.error}>
                                        {errors[key]}
                                    </span>
                                )}
                            </label>
                        )
                    })}
                </div>

                <div className={styles.field}>
                    <span className={styles.label}>Rest</span>
                    <SingleChips
                        label={`Rest after ${exercise.name}`}
                        value={String(item.rest)}
                        options={[...new Set([...REST_OPTIONS, item.rest])]
                            .sort((a, b) => a - b)
                            .map((seconds) => ({ value: String(seconds), label: seconds === 0 ? "None" : formatDuration(seconds) }))}
                        onChange={(next) => onChange({ rest: Number(next ?? 0) })}
                    />
                </div>

                <label className={styles.field} htmlFor={fieldId(`items[${index}].notes`)}>
                    <span className={styles.label}>Notes</span>
                    <input
                        id={fieldId(`items[${index}].notes`)}
                        className={styles.input}
                        value={item.notes}
                        maxLength={BUILDER_LIMITS.notesMax}
                        placeholder="Optional, e.g. left foot only"
                        onChange={(event) => onChange({ notes: event.target.value })}
                    />
                    {errors[`items[${index}].notes`] && (
                        <span className={styles.error}>{errors[`items[${index}].notes`]}</span>
                    )}
                </label>
            </div>

            {!isLast && (
                <button
                    type="button"
                    className={styles.link}
                    aria-pressed={item.linkNext}
                    onClick={() => onChange({ linkNext: !item.linkNext })}
                >
                    <Icon icon={item.linkNext ? "mdi:link-variant" : "mdi:link-variant-off"} width={18} height={18} aria-hidden="true" />
                    {item.linkNext ? "Linked as a circuit" : "Link with next"}
                </button>
            )}
        </li>
    )
}
