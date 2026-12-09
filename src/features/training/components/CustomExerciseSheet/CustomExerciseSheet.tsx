"use client"

/**
 * Make your own drill, or edit one: name it, pick how it's logged.
 *
 * Mounted only while open. Create → toast "Exercise created" → `onCreated`
 * (the picker brings it back selected). Edit → PATCH; the server refuses a
 * measure change once the drill has been logged, and that sentence shows
 * under Measure. Every field error lands under its field; custom_limit shows
 * its sentence above the footer.
 *
 * Defaults are typed in the player's units and sent in kg / metres / seconds.
 */

import { useId, useMemo, useRef, useState } from "react"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { keepFocusProps } from "@/shared/hooks/keepFocus"
import { settleViewport } from "@/shared/utils/settleViewport"

import { useCreateExercise, useTrainingCatalog, useUpdateExercise } from "../../hooks/useTraining"
import { getTrainingErrorMessage, trainingErrorCode, trainingFieldErrors } from "../../trainingErrors"
import type {
    CustomExercisePayload,
    ExerciseDetail,
    TargetField,
    Units,
} from "../../types"
import { DEFAULT_UNITS } from "../../types"
import { MEASURE_EXAMPLES } from "../../utils/catalogLabels"
import { coversAny, playerSportIds, primarySportId } from "../../utils/settingsOptions"
import {
    distanceInputToMetres,
    distanceInputUnit,
    distanceToInput,
    weightInputToKg,
    weightToDisplay,
} from "../../utils/units"
import { MultiChips, SingleChips, Stepper } from "../Controls/Controls"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./CustomExerciseSheet.module.css"

const NAME_MIN = 2
const NAME_MAX = 80
const STEPS_MAX = 8

type Form = {
    name: string
    category: string
    measure: string
    per_side: boolean
    sport_ids: string[]
    steps: string
    youtube_url: string
    sets: number
    targets: Partial<Record<TargetField, string>>
}

const TARGET_LABEL: Record<TargetField, string> = {
    reps: "Reps",
    seconds: "Seconds",
    count: "Count",
    distance_m: "Distance",
    attempts: "Attempts",
    weight_kg: "Weight",
}

const youtubeLink = (exercise?: ExerciseDetail | null) => {
    const clip = exercise?.media.find((row) => row.kind === "youtube" && row.youtube_id)
    if (!clip?.youtube_id) return ""
    return `https://youtu.be/${clip.youtube_id}${clip.start_seconds ? `?t=${clip.start_seconds}` : ""}`
}

/** A target's value as the player types it (their units). */
const targetToInput = (field: TargetField, value: number | null, units: Units): string => {
    if (value == null) return ""
    if (field === "weight_kg") return String(weightToDisplay(value, units.units_weight))
    if (field === "distance_m") return String(distanceToInput(value, units.units_distance))
    return String(value)
}

/** What was typed → the number the server keeps. */
const inputToTarget = (field: TargetField, raw: string, units: Units): number | null => {
    const value = Number(raw.replace(",", "."))
    if (!raw.trim() || !Number.isFinite(value)) return null
    if (field === "weight_kg") return weightInputToKg(value, units.units_weight)
    if (field === "distance_m") return distanceInputToMetres(value, units.units_distance)
    if (field === "seconds") return Math.round(value * 100) / 100
    return Math.round(value)
}

export default function CustomExerciseSheet({
    onClose,
    onCreated,
    exercise,
    units = DEFAULT_UNITS,
}: {
    onClose: () => void
    onCreated?: (exercise: ExerciseDetail) => void
    /** Present → edit mode. */
    exercise?: ExerciseDetail | null
    units?: Units
}) {
    const { show } = useToast()
    const { data: catalog } = useTrainingCatalog()
    const create = useCreateExercise()
    const update = useUpdateExercise()
    const saving = create.isPending || update.isPending
    const editing = Boolean(exercise)
    const formId = useId()

    const initial = useMemo<Form>(() => {
        const primary = primarySportId(catalog)
        return {
            name: exercise?.name ?? "",
            category: exercise?.category.key ?? "",
            measure: exercise?.measure ?? "",
            per_side: exercise?.per_side ?? false,
            sport_ids: exercise?.sport_ids.length ? exercise.sport_ids : primary ? [primary] : [],
            steps: (exercise?.steps ?? []).join("\n"),
            youtube_url: youtubeLink(exercise),
            sets: exercise?.defaults.sets ?? 3,
            targets: exercise
                ? Object.fromEntries(
                      (["reps", "seconds", "count", "distance_m", "attempts", "weight_kg"] as TargetField[]).map((field) => [
                          field,
                          targetToInput(field, exercise.defaults[field], units),
                      ])
                  )
                : {},
        }
        // The catalog arriving later only fills the sport; the form keeps what was typed.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [exercise])

    const [form, setForm] = useState<Form>(initial)
    const [errors, setErrors] = useState<Record<string, string>>({})
    const [banner, setBanner] = useState<string | null>(null)
    const [confirmDiscard, setConfirmDiscard] = useState(false)
    const closeRef = useRef<() => void>(() => {})

    const dirty = JSON.stringify(form) !== JSON.stringify(initial)
    const set = (patch: Partial<Form>) => {
        setForm((current) => ({ ...current, ...patch }))
        const touched = Object.keys(patch)
        if (touched.some((key) => errors[key])) {
            setErrors((current) => {
                const next = { ...current }
                touched.forEach((key) => delete next[key])
                return next
            })
        }
    }

    const sportsInCatalog = catalog?.sports ?? []
    const chosenSports = form.sport_ids.length ? form.sport_ids : playerSportIds(catalog)
    const categories = (catalog?.categories ?? []).filter((row) => coversAny(row, chosenSports))
    const measures = catalog?.measures ?? []
    const measure = measures.find((row) => row.key === form.measure)

    const onSportsChange = (next: string[]) => {
        const still = (catalog?.categories ?? []).find((row) => row.key === form.category)
        const keep = still && coversAny(still, next.length ? next : playerSportIds(catalog))
        set({ sport_ids: next, ...(keep ? {} : { category: "" }) })
    }

    const validate = (): Record<string, string> => {
        const found: Record<string, string> = {}
        const name = form.name.trim()
        if (name.length < NAME_MIN || name.length > NAME_MAX) found.name = `Use ${NAME_MIN} to ${NAME_MAX} characters.`
        if (!form.category) found.category = "Choose a category."
        if (!form.measure) found.measure = "Choose how you log it."
        const steps = form.steps.split("\n").map((line) => line.trim()).filter(Boolean)
        if (steps.length > STEPS_MAX) found.steps = `Up to ${STEPS_MAX} steps, one per line.`
        if (form.youtube_url.trim() && !/youtu\.?be/i.test(form.youtube_url)) found.youtube_url = "Paste a YouTube link."
        for (const target of measure?.targets ?? []) {
            const raw = form.targets[target.key as TargetField] ?? ""
            if (raw.trim() && inputToTarget(target.key as TargetField, raw, units) == null) {
                found[`defaults.${target.key}`] = "Enter a number."
            }
        }
        return found
    }

    const payload = (): CustomExercisePayload => {
        const defaults: CustomExercisePayload["defaults"] = { sets: form.sets }
        for (const target of measure?.targets ?? []) {
            const value = inputToTarget(target.key as TargetField, form.targets[target.key as TargetField] ?? "", units)
            if (value != null) defaults[target.key as TargetField] = value
        }
        const body: CustomExercisePayload = {
            name: form.name.trim(),
            category: form.category,
            measure: form.measure,
            per_side: form.per_side,
            steps: form.steps.split("\n").map((line) => line.trim()).filter(Boolean),
            defaults,
        }
        if (sportsInCatalog.length > 1 && form.sport_ids.length) body.sport_ids = form.sport_ids
        if (!editing && form.youtube_url.trim()) body.youtube_url = form.youtube_url.trim()
        if (editing && form.youtube_url.trim() !== initial.youtube_url) body.youtube_url = form.youtube_url.trim()
        return body
    }

    const submit = async () => {
        if (saving) return
        setBanner(null)
        const found = validate()
        setErrors(found)
        if (Object.keys(found).length) {
            const first = Object.keys(found)[0]
            document.getElementById(`${formId}-${first.replace(/[.[\]]+/g, "-").replace(/-$/, "")}`)?.focus()
            return
        }
        try {
            if (exercise) {
                await update.mutateAsync({ id: exercise.id, body: payload() })
                show({ title: "Exercise saved", variant: "success" })
                void settleViewport()
                closeRef.current()
            } else {
                const created = await create.mutateAsync(payload())
                show({ title: "Exercise created", variant: "success" })
                void settleViewport()
                closeRef.current()
                onCreated?.(created)
            }
        } catch (error) {
            const fields = trainingFieldErrors(error)
            if (Object.keys(fields).length) {
                setErrors(fields)
                return
            }
            if (trainingErrorCode(error) === "custom_limit") {
                setBanner(getTrainingErrorMessage(error, "You can't make more custom exercises."))
                return
            }
            setBanner(getTrainingErrorMessage(error, "Couldn't save this exercise. Try again."))
        }
    }

    const fieldError = (key: string) =>
        errors[key] ? (
            <p className={styles.error} id={`${formId}-${key}-error`} role="alert">
                {errors[key]}
            </p>
        ) : null

    return (
        <>
            <TrainingSheet
                title={editing ? "Edit exercise" : "Create exercise"}
                onClose={onClose}
                intercept={() => {
                    if (saving) return true
                    if (dirty) {
                        setConfirmDiscard(true)
                        return true
                    }
                    return false
                }}
                footer={(close) => {
                    closeRef.current = close
                    return (
                        <div className={styles.footer}>
                            {banner && (
                                <p className={styles.banner} role="alert">
                                    {banner}
                                </p>
                            )}
                            <Button variant="brand" fullWidth loading={saving} onClick={() => void submit()} {...keepFocusProps}>
                                {editing ? "Save" : "Create exercise"}
                            </Button>
                        </div>
                    )
                }}
            >
                {() => (
                    <form
                        className={styles.form}
                        onSubmit={(event) => {
                            event.preventDefault()
                            void submit()
                        }}
                        noValidate
                    >
                        <label className={styles.field}>
                            <span className={styles.label}>Name</span>
                            <input
                                id={`${formId}-name`}
                                className={styles.input}
                                value={form.name}
                                maxLength={NAME_MAX}
                                onChange={(event) => set({ name: event.target.value })}
                                placeholder="Wall passes"
                                aria-invalid={Boolean(errors.name)}
                                aria-describedby={errors.name ? `${formId}-name-error` : undefined}
                                autoComplete="off"
                            />
                            {fieldError("name")}
                        </label>

                        {sportsInCatalog.length > 1 && (
                            <div className={styles.field}>
                                <span className={styles.label}>Sports</span>
                                <MultiChips
                                    label="Sports"
                                    options={sportsInCatalog.map((sport) => ({ value: sport.id, label: sport.name }))}
                                    value={form.sport_ids}
                                    onChange={onSportsChange}
                                />
                                {fieldError("sport_ids")}
                            </div>
                        )}

                        <div className={styles.field} id={`${formId}-category`} tabIndex={-1}>
                            <span className={styles.label}>Category</span>
                            <SingleChips
                                label="Category"
                                options={categories.map((row) => ({ value: row.key, label: row.name, icon: row.icon || undefined }))}
                                value={form.category || null}
                                onChange={(category) => set({ category: category ?? "" })}
                            />
                            {fieldError("category")}
                        </div>

                        <div className={styles.field} id={`${formId}-measure`} tabIndex={-1}>
                            <span className={styles.label}>How you log it</span>
                            <div className={styles.measures} role="radiogroup" aria-label="How you log it">
                                {measures.map((row) => {
                                    const on = row.key === form.measure
                                    return (
                                        <button
                                            key={row.key}
                                            type="button"
                                            role="radio"
                                            aria-checked={on}
                                            className={styles.measure}
                                            data-on={on ? "" : undefined}
                                            onClick={() => set({ measure: row.key })}
                                        >
                                            <span className={styles.measureName}>{row.label}</span>
                                            {MEASURE_EXAMPLES[row.key] && (
                                                <span className={styles.measureExample}>{MEASURE_EXAMPLES[row.key]}</span>
                                            )}
                                        </button>
                                    )
                                })}
                            </div>
                            {fieldError("measure")}
                        </div>

                        <label className={styles.toggleRow}>
                            <span>
                                <span className={styles.label}>Per side</span>
                                <span className={styles.hint}>Log the left and right separately.</span>
                            </span>
                            <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={form.per_side}
                                onChange={(event) => set({ per_side: event.target.checked })}
                            />
                        </label>

                        {measure && (
                            <div className={styles.field}>
                                <span className={styles.label}>Defaults</span>
                                <div className={styles.defaults}>
                                    <div className={styles.defaultSets}>
                                        <span className={styles.hint}>Sets</span>
                                        <Stepper label="Sets" value={form.sets} min={1} max={20} onChange={(sets) => set({ sets })} />
                                    </div>
                                    {measure.targets.map((target) => {
                                        const field = target.key as TargetField
                                        const unit =
                                            field === "weight_kg"
                                                ? units.units_weight
                                                : field === "distance_m"
                                                  ? distanceInputUnit(units.units_distance)
                                                  : field === "seconds"
                                                    ? "s"
                                                    : ""
                                        const key = `defaults.${field}`
                                        return (
                                            <label key={field} className={styles.targetField}>
                                                <span className={styles.hint}>
                                                    {TARGET_LABEL[field] ?? field}
                                                    {unit ? ` (${unit})` : ""}
                                                </span>
                                                <input
                                                    id={`${formId}-defaults-${field}`}
                                                    className={styles.input}
                                                    inputMode="decimal"
                                                    value={form.targets[field] ?? ""}
                                                    onChange={(event) =>
                                                        set({ targets: { ...form.targets, [field]: event.target.value } })
                                                    }
                                                    aria-invalid={Boolean(errors[key])}
                                                />
                                                {fieldError(key)}
                                            </label>
                                        )
                                    })}
                                </div>
                            </div>
                        )}

                        <label className={styles.field}>
                            <span className={styles.label}>Steps (optional)</span>
                            <textarea
                                id={`${formId}-steps`}
                                className={styles.textarea}
                                rows={4}
                                value={form.steps}
                                onChange={(event) => set({ steps: event.target.value })}
                                placeholder={"One step per line\nUp to 8"}
                                aria-invalid={Boolean(errors.steps)}
                            />
                            {fieldError("steps")}
                        </label>

                        <label className={styles.field}>
                            <span className={styles.label}>
                                <Icon icon="mdi:youtube" width={16} height={16} aria-hidden="true" /> YouTube link (optional)
                            </span>
                            <input
                                id={`${formId}-youtube_url`}
                                className={styles.input}
                                type="url"
                                inputMode="url"
                                value={form.youtube_url}
                                onChange={(event) => set({ youtube_url: event.target.value })}
                                placeholder="https://youtu.be/…"
                                aria-invalid={Boolean(errors.youtube_url)}
                                autoComplete="off"
                            />
                            {fieldError("youtube_url")}
                        </label>
                    </form>
                )}
            </TrainingSheet>

            <ConfirmDialog
                open={confirmDiscard}
                title="Discard changes?"
                message="What you've typed here won't be saved."
                confirmLabel="Discard"
                cancelLabel="Keep editing"
                tone="danger"
                onConfirm={() => {
                    setConfirmDiscard(false)
                    setForm(initial)
                    void settleViewport()
                    // The form now matches what it opened with, so the close goes through.
                    setTimeout(() => closeRef.current(), 0)
                }}
                onCancel={() => setConfirmDiscard(false)}
            />
        </>
    )
}
