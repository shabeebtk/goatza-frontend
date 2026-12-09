/**
 * The routine builder's draft, pure. Targets are kept as the text in their
 * boxes (in the player's units) and converted only when saving, so typing
 * "62." never turns into "62". Circuits are a "link with next" flag per item;
 * runs of linked items become groups when saving.
 */

import type { Catalog, ExerciseItem, RoutineDetail, RoutinePayload, TargetField, Units } from "../../types"
import { TARGET_FIELDS } from "../../types"
import { fieldError, fromInputText, measureFields, requiredTargets, toInputText } from "../../utils/fieldInput"
import { measureSpec } from "../../utils/measures"

export const BUILDER_LIMITS = {
    nameMin: 2,
    nameMax: 80,
    folderMax: 40,
    descriptionMax: 500,
    notesMax: 200,
    items: 30,
    setsMin: 1,
    setsMax: 20,
} as const

export const REST_OPTIONS = [0, 30, 45, 60, 90, 120, 180] as const

export type DraftExercise = {
    id: string
    name: string
    measure: string
    perSide: boolean
    thumbUrl: string | null
    categoryKey: string
    available: boolean
}

export type DraftItem = {
    key: string
    exercise: DraftExercise
    sets: number
    targets: Partial<Record<TargetField, string>>
    rest: number
    notes: string
    linkNext: boolean
}

export type Draft = {
    name: string
    folder: string
    description: string
    sportIds: string[]
    items: DraftItem[]
}

export type DraftErrors = Record<string, string>

let counter = 0
const itemKey = () => `item-${Date.now().toString(36)}-${(counter += 1)}`

export const emptyDraft = (): Draft => ({ name: "", folder: "", description: "", sportIds: [], items: [] })

/** The target fields an item shows, in order: the catalog's, else the measure's columns. */
export const targetFieldsFor = (catalog: Catalog | undefined, measure: string): TargetField[] => {
    const fromCatalog = (catalog?.measures.find((row) => row.key === measure)?.targets ?? [])
        .map((target) => target.key)
        .filter((key): key is TargetField => (TARGET_FIELDS as readonly string[]).includes(key))
    if (fromCatalog.length) return fromCatalog
    return measureSpec(measure).columns.filter((key): key is TargetField => (TARGET_FIELDS as readonly string[]).includes(key))
}

const textTargets = (source: Partial<Record<TargetField, number | null>>, units: Units) => {
    const out: Partial<Record<TargetField, string>> = {}
    for (const field of TARGET_FIELDS) {
        const value = source[field]
        if (value != null) out[field] = toInputText(field, value, units)
    }
    return out
}

export const itemFromExercise = (exercise: ExerciseItem, restDefault: number, units: Units): DraftItem => ({
    key: itemKey(),
    exercise: {
        id: exercise.id,
        name: exercise.name,
        measure: exercise.measure,
        perSide: exercise.per_side,
        thumbUrl: exercise.thumb_url,
        categoryKey: exercise.category.key,
        available: true,
    },
    sets: Math.min(BUILDER_LIMITS.setsMax, Math.max(BUILDER_LIMITS.setsMin, exercise.defaults.sets ?? 3)),
    targets: textTargets(exercise.defaults, units),
    // The player's own rest setting, not the exercise's.
    rest: restDefault,
    notes: "",
    linkNext: false,
})

export const draftFromRoutine = (routine: RoutineDetail, units: Units): Draft => ({
    name: routine.name,
    folder: routine.folder,
    description: routine.description,
    sportIds: routine.sport_ids,
    items: routine.items.map((item, index) => {
        const next = routine.items[index + 1]
        return {
            key: itemKey(),
            exercise: {
                id: item.exercise.id,
                name: item.exercise.name,
                measure: item.exercise.measure,
                perSide: item.exercise.per_side,
                thumbUrl: item.exercise.thumb_url,
                categoryKey: item.exercise.category_key,
                available: item.exercise.available,
            },
            sets: item.sets,
            targets: textTargets(item, units),
            rest: item.rest_seconds,
            notes: item.notes,
            linkNext: item.group != null && next?.group === item.group,
        }
    }),
})

/** Group numbers from the link flags: each linked run is one group. */
export const groupsOf = (items: Pick<DraftItem, "linkNext">[]): (number | null)[] => {
    const groups: (number | null)[] = items.map(() => null)
    let next = 1
    for (let i = 0; i < items.length; i += 1) {
        const linkedFromAbove = i > 0 && items[i - 1].linkNext
        const linksDown = items[i].linkNext && i < items.length - 1
        if (linkedFromAbove) groups[i] = groups[i - 1]
        else if (linksDown) groups[i] = next++
    }
    return groups
}

/** Every problem with the draft, keyed like the server's errors. */
export const validateDraft = (draft: Draft, catalog: Catalog | undefined, units: Units): DraftErrors => {
    const errors: DraftErrors = {}
    const name = draft.name.trim()
    if (name.length < BUILDER_LIMITS.nameMin) errors.name = "Give it a name (at least 2 characters)."
    else if (name.length > BUILDER_LIMITS.nameMax) errors.name = `At most ${BUILDER_LIMITS.nameMax} characters.`
    if (draft.folder.trim().length > BUILDER_LIMITS.folderMax) errors.folder = `At most ${BUILDER_LIMITS.folderMax} characters.`
    if (draft.description.length > BUILDER_LIMITS.descriptionMax) {
        errors.description = `At most ${BUILDER_LIMITS.descriptionMax} characters.`
    }
    if (draft.items.length === 0) errors.items = "Add at least one exercise."
    if (draft.items.length > BUILDER_LIMITS.items) errors.items = `A routine can have up to ${BUILDER_LIMITS.items} exercises.`

    draft.items.forEach((item, index) => {
        const rules = measureFields(catalog, item.exercise.measure)
        const required = requiredTargets(catalog, item.exercise.measure)
        for (const field of targetFieldsFor(catalog, item.exercise.measure)) {
            const value = fromInputText(field, item.targets[field] ?? "", units)
            const message = fieldError(field, value, rules[field], units, required.includes(field))
            if (message) errors[`items[${index}].${field}`] = message
        }
        if (item.notes.length > BUILDER_LIMITS.notesMax) errors[`items[${index}].notes`] = `At most ${BUILDER_LIMITS.notesMax} characters.`
    })
    return errors
}

export const draftToPayload = (draft: Draft, catalog: Catalog | undefined, units: Units): RoutinePayload => {
    const groups = groupsOf(draft.items)
    return {
        name: draft.name.trim(),
        folder: draft.folder.trim(),
        description: draft.description.trim(),
        sport_ids: draft.sportIds,
        items: draft.items.map((item, index) => {
            const payload: RoutinePayload["items"][number] = {
                exercise_id: item.exercise.id,
                group: groups[index],
                sets: item.sets,
                rest_seconds: item.rest,
                notes: item.notes.trim(),
            }
            for (const field of targetFieldsFor(catalog, item.exercise.measure)) {
                const value = fromInputText(field, item.targets[field] ?? "", units)
                if (value != null && !Number.isNaN(value)) payload[field] = value
            }
            return payload
        }),
    }
}

/** The server's keys are the same as ours ("items[2].seconds"), so they map straight on. */
export const firstErrorKey = (errors: DraftErrors): string | null => {
    const order = ["name", "folder", "description", "items"]
    for (const key of order) if (errors[key]) return key
    const itemKeys = Object.keys(errors).filter((key) => key.startsWith("items["))
    itemKeys.sort((a, b) => Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0))
    return itemKeys[0] ?? Object.keys(errors)[0] ?? null
}
