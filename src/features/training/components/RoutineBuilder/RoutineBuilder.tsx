"use client"

/**
 * /training/routines/new (?exercise=<id> starts with it) and
 * /training/routines/[id]/edit. A focused screen: its own header, the
 * routine's details, its items as cards, and a sticky "Save routine".
 *
 * Saving checks the catalog's ranges first and shows each problem under its
 * field; the server's field errors ("items[2].seconds") land the same way.
 * A plan refusal opens the upgrade sheet by itself and the builder keeps
 * everything. Back with changes asks "Discard changes?" (useGuardedBack).
 */

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { navigateAwayFromOverlays } from "@/shared/hooks/useBackToClose"
import { useGuardedBack } from "@/shared/hooks/useGuardedBack"
import { hasInAppHistory } from "@/shared/hooks/useSmartBack"
import { settleViewport } from "@/shared/utils/settleViewport"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import {
    useCreateRoutine,
    useExercise,
    useRoutine,
    useTrainingCatalog,
    useUpdateRoutine,
} from "../../hooks/useTraining"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { getTrainingErrorMessage, isPlanRefusal, trainingErrorCode, trainingFieldErrors } from "../../trainingErrors"
import type { ExerciseItem } from "../../types"
import { MultiChips, RetryState } from "../Controls/Controls"
import ExercisePicker from "../ExercisePicker/ExercisePicker"
import {
    BUILDER_LIMITS,
    draftFromRoutine,
    draftToPayload,
    emptyDraft,
    firstErrorKey,
    groupsOf,
    itemFromExercise,
    validateDraft,
    type Draft,
    type DraftErrors,
    type DraftItem,
} from "./builderDraft"
import BuilderItemCard from "./BuilderItemCard"
import styles from "./RoutineBuilder.module.css"

const fieldId = (key: string) => `rb-${key.replace(/[[\].]/g, "-")}`

export default function RoutineBuilder({ routineId }: { routineId?: string }) {
    const router = useRouter()
    const { show } = useToast()
    const editing = Boolean(routineId)
    const { data: catalog } = useTrainingCatalog()
    const { units, settings } = useTrainingUnits()
    const restDefault = settings?.rest_default_seconds ?? 60

    const routineQuery = useRoutine(routineId)
    const [presetId] = useState<string | null>(() =>
        typeof window === "undefined" || routineId ? null : new URLSearchParams(window.location.search).get("exercise")
    )
    const presetQuery = useExercise(presetId)

    const create = useCreateRoutine()
    const update = useUpdateRoutine()
    const saving = create.isPending || update.isPending

    const [edited, setEdited] = useState<Draft | null>(null)
    const [errors, setErrors] = useState<DraftErrors>({})
    const [picking, setPicking] = useState(false)
    const [askDiscard, setAskDiscard] = useState(false)

    const seed: Draft | null = editing
        ? routineQuery.data
            ? draftFromRoutine(routineQuery.data, units)
            : null
        : {
              ...emptyDraft(),
              items: presetQuery.data ? [itemFromExercise(presetQuery.data, restDefault, units)] : [],
          }
    const draft = edited ?? seed
    const dirty = edited !== null

    const fallback = routineId ? `/training/routines/${routineId}` : "/training"
    const leave = () => {
        if (hasInAppHistory()) router.back()
        else router.replace(fallback)
    }

    const { guard, close } = useGuardedBack(leave, () => {
        if (saving) return true
        setAskDiscard(true)
        return true
    }, { settleFirst: true })

    const change = (patch: Partial<Draft>) => {
        if (!draft) return
        setEdited({ ...draft, ...patch })
    }
    const changeItem = (key: string, patch: Partial<DraftItem>) => {
        if (!draft) return
        setEdited({ ...draft, items: draft.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) })
        // An edited field drops its own error; the rest stay until the next save.
        const index = draft.items.findIndex((item) => item.key === key)
        if (index >= 0) {
            setErrors((current) => {
                const next = { ...current }
                for (const field of Object.keys(patch)) {
                    if (field === "targets") {
                        for (const target of Object.keys(patch.targets ?? {})) delete next[`items[${index}].${target}`]
                    } else delete next[`items[${index}].${field}`]
                }
                return next
            })
        }
    }

    const addPicked = (items: ExerciseItem[]) => {
        if (!draft) return
        const room = BUILDER_LIMITS.items - draft.items.length
        const added = items.slice(0, room).map((item) => itemFromExercise(item, restDefault, units))
        setEdited({ ...draft, items: [...draft.items, ...added] })
        setErrors((current) => {
            const next = { ...current }
            delete next.items
            return next
        })
    }

    const move = (index: number, delta: -1 | 1) => {
        if (!draft) return
        const target = index + delta
        if (target < 0 || target >= draft.items.length) return
        const items = [...draft.items]
        ;[items[index], items[target]] = [items[target], items[index]]
        setEdited({ ...draft, items })
        setErrors({})
    }

    const removeItem = (key: string) => {
        if (!draft) return
        // A last item's "link with next" links nothing (groupsOf ignores it).
        setEdited({ ...draft, items: draft.items.filter((item) => item.key !== key) })
        setErrors({})
    }

    const focusError = (found: DraftErrors) => {
        const key = firstErrorKey(found)
        if (!key) return
        requestAnimationFrame(() => {
            const el =
                document.getElementById(fieldId(key)) ??
                (key.startsWith("items[") ? document.getElementById(fieldId(key.replace(/\.[^.]+$/, ""))) : null)
            el?.scrollIntoView({ block: "center", behavior: "smooth" })
            if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.focus({ preventScroll: true })
        })
    }

    const save = () => {
        if (!draft || saving) return
        const found = validateDraft(draft, catalog, units)
        setErrors(found)
        if (Object.keys(found).length) {
            focusError(found)
            return
        }
        const body = draftToPayload(draft, catalog, units)
        const onError = (error: unknown) => {
            if (isPlanRefusal(error)) return
            const fields = trainingFieldErrors(error)
            if (Object.keys(fields).length) {
                setErrors(fields)
                focusError(fields)
                return
            }
            const code = trainingErrorCode(error)
            show({
                title: getTrainingErrorMessage(error, code === "routine_limit" ? "You can't add more routines." : "Couldn't save this routine."),
                variant: "error",
            })
        }
        const onSaved = (id: string) => {
            void settleViewport()
            show({ title: "Routine saved", variant: "success" })
            // Out through the guard's entry, replacing the builder's own.
            navigateAwayFromOverlays(`/training/routines/${id}`, { push: (href) => router.replace(href) })
        }
        if (routineId) {
            update.mutate({ id: routineId, body }, { onSuccess: (routine) => onSaved(routine.id), onError })
        } else {
            create.mutate(body, { onSuccess: (routine) => onSaved(routine.id), onError })
        }
    }

    const sports = catalog?.sports ?? []
    const groups = draft ? groupsOf(draft.items) : []

    const header = (
        <header className={styles.header}>
            <div className={styles.headerRow}>
                <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Back"
                    onClick={() => {
                        if (dirty) setAskDiscard(true)
                        else leave()
                    }}
                >
                    <Icon icon="mdi:arrow-left" width={24} height={24} />
                </button>
                <h1 className={styles.title}>{editing ? "Edit routine" : "New routine"}</h1>
            </div>
        </header>
    )

    if (!draft) {
        return (
            <div className={styles.screen}>
                {header}
                <div className={styles.body}>
                    {routineQuery.isError ? (
                        <RetryState
                            message={getTrainingErrorMessage(routineQuery.error, "Couldn't load this routine.")}
                            onRetry={() => void routineQuery.refetch()}
                        />
                    ) : (
                        <div className={styles.skeleton} aria-busy="true" />
                    )}
                </div>
            </div>
        )
    }

    if (editing && routineQuery.data?.is_official) {
        return (
            <div className={styles.screen}>
                {header}
                <div className={styles.body}>
                    <RetryState message="Goatza routines can't be edited. Save a copy to change it." icon="mdi:lock-outline" />
                </div>
            </div>
        )
    }

    return (
        <div className={styles.screen}>
            {dirty && guard}
            {header}

            <div className={styles.body}>
                <section className={styles.card} aria-label="Routine details">
                    <label className={styles.field} htmlFor={fieldId("name")}>
                        <span className={styles.label}>
                            Name <span className={styles.req} aria-hidden="true">*</span>
                        </span>
                        <input
                            id={fieldId("name")}
                            className={styles.input}
                            value={draft.name}
                            maxLength={BUILDER_LIMITS.nameMax}
                            placeholder="e.g. Weak foot finishing"
                            aria-invalid={errors.name ? true : undefined}
                            aria-describedby={errors.name ? `${fieldId("name")}-error` : undefined}
                            onChange={(event) => {
                                change({ name: event.target.value })
                                if (errors.name) {
                                    setErrors((current) => {
                                        const next = { ...current }
                                        delete next.name
                                        return next
                                    })
                                }
                            }}
                        />
                        {errors.name && (
                            <span id={`${fieldId("name")}-error`} className={styles.error}>
                                {errors.name}
                            </span>
                        )}
                    </label>

                    <label className={styles.field} htmlFor={fieldId("folder")}>
                        <span className={styles.label}>Folder</span>
                        <input
                            id={fieldId("folder")}
                            className={styles.input}
                            value={draft.folder}
                            maxLength={BUILDER_LIMITS.folderMax}
                            placeholder="Optional, e.g. Pre-season"
                            onChange={(event) => change({ folder: event.target.value })}
                        />
                        {errors.folder && <span className={styles.error}>{errors.folder}</span>}
                    </label>

                    <label className={styles.field} htmlFor={fieldId("description")}>
                        <span className={styles.label}>Description</span>
                        <textarea
                            id={fieldId("description")}
                            className={styles.textarea}
                            value={draft.description}
                            maxLength={BUILDER_LIMITS.descriptionMax}
                            rows={3}
                            placeholder="Optional"
                            onChange={(event) => change({ description: event.target.value })}
                        />
                        <span className={styles.counter}>
                            {draft.description.length}/{BUILDER_LIMITS.descriptionMax}
                        </span>
                        {errors.description && <span className={styles.error}>{errors.description}</span>}
                    </label>

                    {sports.length > 1 && (
                        <div className={styles.field}>
                            <span className={styles.label}>Sports</span>
                            <MultiChips
                                label="Sports"
                                value={draft.sportIds}
                                options={sports.map((sport) => ({ value: sport.id, label: sport.name }))}
                                onChange={(sportIds) => change({ sportIds })}
                            />
                            <span className={styles.hint}>None picked means every sport.</span>
                        </div>
                    )}
                </section>

                <section aria-labelledby="rb-items-title" className={styles.itemsSection}>
                    <div className={styles.itemsHead}>
                        <h2 id="rb-items-title" className={styles.sectionTitle}>
                            Exercises <span className={styles.count}>{draft.items.length}/{BUILDER_LIMITS.items}</span>
                        </h2>
                    </div>
                    {errors.items && (
                        <p id={fieldId("items")} className={styles.error} role="alert">
                            {errors.items}
                        </p>
                    )}
                    <ol className={styles.items}>
                        {draft.items.map((item, index) => (
                            <BuilderItemCard
                                key={item.key}
                                item={item}
                                index={index}
                                count={draft.items.length}
                                inCircuit={groups[index] != null}
                                catalog={catalog}
                                units={units}
                                errors={errors}
                                fieldId={fieldId}
                                onChange={(patch) => changeItem(item.key, patch)}
                                onMove={(delta) => move(index, delta)}
                                onRemove={() => removeItem(item.key)}
                            />
                        ))}
                    </ol>
                    <Button
                        variant="outline"
                        fullWidth
                        leftIcon={<Icon icon="mdi:plus" width={20} height={20} />}
                        disabled={draft.items.length >= BUILDER_LIMITS.items}
                        onClick={() => setPicking(true)}
                    >
                        Add exercises
                    </Button>
                </section>
            </div>

            <footer className={styles.footer}>
                <Button fullWidth size="lg" loading={saving} onClick={save}>
                    Save routine
                </Button>
            </footer>

            <OverlayPresence>
                {picking && (
                    <ExercisePicker
                        room={BUILDER_LIMITS.items - draft.items.length}
                        max={BUILDER_LIMITS.items}
                        onPick={addPicked}
                        onClose={() => setPicking(false)}
                    />
                )}
            </OverlayPresence>

            <ConfirmDialog
                open={askDiscard}
                title="Discard changes?"
                message="What you changed here won't be saved."
                confirmLabel="Discard"
                cancelLabel="Keep editing"
                tone="danger"
                onConfirm={() => {
                    setAskDiscard(false)
                    void settleViewport()
                    if (dirty) close()
                    else leave()
                }}
                onCancel={() => setAskDiscard(false)}
            />
        </div>
    )
}
