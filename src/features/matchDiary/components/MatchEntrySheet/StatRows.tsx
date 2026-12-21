"use client"

/** A run of the sport's stats, bound to the form. Which ones is the caller's call. */

import { useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"

import type { MatchEntryFormValues, MatchStatField } from "../../types"
import StatInputRow, { type StatInputChange } from "./StatInputRow"

export default function StatRows({
    fields,
    labelFor,
    disabled,
    maxFor,
    limitNoteId,
}: {
    fields: MatchStatField[]
    /** Another name for a row, "My goals". The catalog's own when left out. */
    labelFor?: (field: MatchStatField) => string
    disabled: boolean
    /** How high a row's + may step (`statCaps`); undefined = no limit. */
    maxFor?: (field: MatchStatField) => number | undefined
    /** The note that explains a stopped +, passed to every row. */
    limitNoteId?: string
}) {
    const {
        control,
        getValues,
        setValue,
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const stats = useWatch({ control, name: "stats" })
    /** "Goals is a whole number." and the like, keyed by field id. */
    const [notes, setNotes] = useState<Record<string, string | null>>({})

    const onChange = (fieldId: string, change: StatInputChange) => {
        const current = getValues("stats")
        const exists = current.some((stat) => stat.stat_field_id === fieldId)
        setValue(
            "stats",
            exists
                ? current.map((stat) =>
                    stat.stat_field_id === fieldId ? { ...stat, value: change.value } : stat
                )
                : [...current, { stat_field_id: fieldId, value: change.value }],
            { shouldValidate: true, shouldDirty: true }
        )
        setNotes((shown) => ({ ...shown, [fieldId]: change.note }))
    }

    /**
     * What Zod found that the keystroke filter could not (a paste, mostly). An
     * array field's errors are "the array failed" or "an item failed", and only
     * the second is indexable.
     */
    const errorFor = (fieldId: string): string | undefined => {
        const index = stats.findIndex((stat) => stat.stat_field_id === fieldId)
        if (index < 0 || !Array.isArray(errors.stats)) return undefined
        return (errors.stats as { value?: { message?: string } }[])[index]?.value?.message
    }

    return fields.map((field) => (
        <StatInputRow
            key={field.id}
            field={field}
            label={labelFor?.(field)}
            value={stats.find((stat) => stat.stat_field_id === field.id)?.value ?? ""}
            error={errorFor(field.id)}
            note={notes[field.id] ?? null}
            disabled={disabled}
            max={maxFor?.(field)}
            limitNoteId={limitNoteId}
            onChange={(change) => onChange(field.id, change)}
        />
    ))
}
