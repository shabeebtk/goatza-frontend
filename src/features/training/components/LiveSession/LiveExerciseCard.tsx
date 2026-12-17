"use client"

/**
 * One exercise in the session: its name (a tap opens how to do it), ⋯ for
 * notes, rest and remove, and the set table:
 *
 *     Set · Previous · the measure's fields · ✓
 *
 * Previous is last time's matching set; a tap copies it in. Placeholders show
 * the target, else last time. ✓ ticks (filling empty fields from the target or
 * last time) or names the field still missing, which takes focus. The next-up
 * row has a light tint (no outline) and carries the timer for a timed measure.
 * A value that beats last time gets a small trophy on its box
 * (`recordFieldVsPrevious`).
 */

import { Fragment, useState, type FocusEvent } from "react"
import { Icon } from "@iconify/react"

import { useToast } from "@/shared/components/ui/Toast/Toast"

import { unlockSounds, type CueSettings } from "../../sounds"
import { useLiveSessionStore } from "../../store/liveSession.store"
import { previousFor, recordFieldVsPrevious, roundOf, type LiveExercise, type LivePointer, type LiveSet, type LiveTimer } from "../../store/liveSessionLogic"
import type { Catalog, LoggedSet, SetField, SetValues, Units } from "../../types"
import { DEFAULT_CATEGORY_ICON } from "../../utils/catalogLabels"
import { fieldUnit, measureFields, toInputText } from "../../utils/fieldInput"
import { formatClock, formatSetValues } from "../../utils/format"
import { COLUMN_LABEL, countdownSeconds, measureSpec } from "../../utils/measures"
import NumberCell, { LIVE_INPUT_ATTR } from "./NumberCell"
import RecordMark from "./RecordMark"
import TimerPanel from "./TimerPanel"
import styles from "./LiveSession.module.css"

export const liveRowId = (setKey: string) => `live-row-${setKey}`
const inputId = (setKey: string, field: SetField) => `live-${setKey}-${field}`

const setLabel = (exercise: LiveExercise, index: number, set: LiveSet) =>
    `${roundOf(exercise, index) + 1}${set.side === "left" ? "L" : set.side === "right" ? "R" : ""}`

const ASK_LABEL: Partial<Record<SetField, string>> = { count: "How many?", rounds: "How many rounds?" }

export default function LiveExerciseCard({
    exercise,
    current,
    timer,
    last,
    catalog,
    units,
    cues,
    onOpenHowTo,
    onOpenOptions,
}: {
    exercise: LiveExercise
    current: LivePointer
    timer: LiveTimer
    last: LoggedSet[] | null
    catalog: Catalog | undefined
    units: Units
    cues: CueSettings
    onOpenHowTo: () => void
    onOpenOptions: () => void
}) {
    const { show } = useToast()
    const updateValues = useLiveSessionStore((s) => s.updateValues)
    const toggleDone = useLiveSessionStore((s) => s.toggleDone)
    const autoTick = useLiveSessionStore((s) => s.autoTick)
    const addSet = useLiveSessionStore((s) => s.addSet)
    const removeSet = useLiveSessionStore((s) => s.removeSet)
    const startTimer = useLiveSessionStore((s) => s.startTimer)

    const [menuFor, setMenuFor] = useState<string | null>(null)
    const [asking, setAsking] = useState<string | null>(null)

    const catalogMeasure = catalog?.measures.find((row) => row.key === exercise.measure)
    const spec = measureSpec(exercise.measure, catalogMeasure)
    const rules = measureFields(catalog, exercise.measure)
    const icon = catalog?.categories.find((row) => row.key === exercise.categoryKey)?.icon || DEFAULT_CATEGORY_ICON
    const timerHere = timer && exercise.sets.some((set) => set.key === timer.setKey) ? timer : null

    const tick = (set: LiveSet) => {
        unlockSounds()
        const previous = previousFor(exercise, set, last)
        const result = toggleDone(set.key, { previous, required: spec.required })
        if (!result.ok) {
            const el = document.getElementById(inputId(set.key, result.field))
            el?.focus()
            show({ title: `Enter ${COLUMN_LABEL[result.field].toLowerCase()} first`, variant: "info" })
        }
        if (asking === set.key) setAsking(null)
    }

    /**
     * Leaving a field with a value in it ticks the set, quietly (no rest
     * timer). Not while focus moves to another field or button OF THE SAME
     * SET — weight → reps, or the ✓ itself — or the set would tick half-typed.
     * Reads the set back from the store: the value was committed on change,
     * after this render's `set` was taken.
     */
    const leaveField = (set: LiveSet, event: FocusEvent<HTMLElement>) => {
        const next = event.relatedTarget as HTMLElement | null
        if (next?.closest("[data-live-set]")?.getAttribute("data-live-set") === set.key) return
        const fresh = useLiveSessionStore.getState().session?.exercises
            .find((row) => row.key === exercise.key)?.sets.find((row) => row.key === set.key)
        if (!fresh || fresh.done) return
        autoTick(set.key, { previous: previousFor(exercise, fresh, last), required: spec.required })
    }

    const copyPrevious = (set: LiveSet, previous: LoggedSet) => {
        const partial: Partial<SetValues> = {}
        for (const field of spec.columns) {
            if (previous[field] != null) partial[field] = previous[field]
        }
        updateValues(set.key, partial)
    }

    const startFor = (set: LiveSet) => {
        unlockSounds()
        if (spec.timer === "stopwatch") {
            startTimer(set.key, "stopwatch", null, false)
            return
        }
        const seconds = countdownSeconds(spec, set.target) ?? set.values.seconds
        if (seconds && seconds > 0) startTimer(set.key, "countdown", seconds, true)
        // `time` with no target counts up, with Stop.
        else startTimer(set.key, "stopwatch", null, false)
    }

    const timerLabel = (set: LiveSet): string | null => {
        if (!spec.timer) return null
        if (spec.timer === "stopwatch") return "Start stopwatch"
        const seconds = countdownSeconds(spec, set.target) ?? set.values.seconds
        if (!seconds) return exercise.measure === "time" ? "Start timer" : null
        return exercise.measure === "count_in_time" ? `Start ${seconds}s` : `Start ${formatClock(seconds)}`
    }

    return (
        <article className={styles.card} aria-label={exercise.name}>
            <div className={styles.cardHead}>
                <button type="button" className={styles.cardTitle} onClick={onOpenHowTo}>
                    <span className={styles.cardThumb} aria-hidden="true">
                        {exercise.thumbUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={exercise.thumbUrl} alt="" width={44} height={44} decoding="async" />
                        ) : (
                            <Icon icon={icon} width={22} height={22} />
                        )}
                    </span>
                    <span className={styles.cardName}>
                        {exercise.name}
                        <span className={styles.cardHint}>How to</span>
                    </span>
                </button>
                <button type="button" className={styles.iconBtn} aria-label={`${exercise.name} options`} onClick={onOpenOptions}>
                    <Icon icon="mdi:dots-horizontal" width={22} height={22} />
                </button>
            </div>
            {exercise.notes && <p className={styles.cardNotes}>{exercise.notes}</p>}

            {timerHere && (
                <TimerPanel
                    key={`${timerHere.setKey}-${timerHere.startedAt}`}
                    timer={timerHere}
                    cues={cues}
                    onFinished={() => {
                        const set = exercise.sets.find((row) => row.key === timerHere.setKey)
                        if (!set) return
                        if (spec.askAfter) {
                            setAsking(set.key)
                            requestAnimationFrame(() => document.getElementById(`${inputId(set.key, spec.askAfter as SetField)}-ask`)?.focus())
                        } else {
                            // Read the filled value back before ticking.
                            requestAnimationFrame(() => tick(useLiveSessionStore.getState().session?.exercises
                                .find((row) => row.key === exercise.key)?.sets.find((row) => row.key === set.key) ?? set))
                        }
                    }}
                />
            )}

            <table className={styles.table} data-hidden={timerHere ? "" : undefined}>
                <thead>
                    <tr>
                        <th scope="col" className={styles.colSet}>Set</th>
                        <th scope="col" className={styles.colPrev}>Previous</th>
                        {spec.columns.map((field) => (
                            <th key={field} scope="col">
                                {COLUMN_LABEL[field]}
                                {fieldUnit(field, units) ? <span className={styles.unit}> {fieldUnit(field, units)}</span> : null}
                            </th>
                        ))}
                        <th scope="col" className={styles.colCheck}>
                            <span className={styles.srOnly}>Done</span>
                            <Icon icon="mdi:check" width={16} height={16} aria-hidden="true" />
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {exercise.sets.map((set, index) => {
                        const previous = previousFor(exercise, set, last)
                        const recordField = recordFieldVsPrevious(exercise.measure, catalogMeasure, set.values, previous)
                        const isNext = current?.setKey === set.key
                        const label = setLabel(exercise, index, set)
                        const startLabel = isNext && !timer ? timerLabel(set) : null
                        return (
                            <Fragment key={set.key}>
                                <tr
                                    id={liveRowId(set.key)}
                                    data-live-set={set.key}
                                    className={styles.row}
                                    data-done={set.done ? "" : undefined}
                                    data-next={isNext ? "" : undefined}
                                >
                                    <td className={styles.colSet}>
                                        <button
                                            type="button"
                                            className={styles.setBtn}
                                            aria-expanded={menuFor === set.key}
                                            aria-label={`Set ${label} options`}
                                            onClick={() => setMenuFor(menuFor === set.key ? null : set.key)}
                                        >
                                            {label}
                                        </button>
                                    </td>
                                    <td className={styles.colPrev}>
                                        {previous ? (
                                            <button
                                                type="button"
                                                className={styles.prevBtn}
                                                aria-label={`Copy last time: ${formatSetValues(exercise.measure, previous, units)}`}
                                                onClick={() => copyPrevious(set, previous)}
                                            >
                                                {formatSetValues(exercise.measure, previous, units)}
                                            </button>
                                        ) : (
                                            <span className={styles.muted}>—</span>
                                        )}
                                    </td>
                                    {spec.columns.map((field) => {
                                        const hint = set.target?.[field] ?? previous?.[field] ?? null
                                        return (
                                            <td key={field} className={styles.valueCell}>
                                                {recordField === field && <RecordMark />}
                                                <NumberCell
                                                    id={inputId(set.key, field)}
                                                    field={field}
                                                    value={set.values[field]}
                                                    placeholder={hint != null ? toInputText(field, hint, units) : ""}
                                                    units={units}
                                                    rule={rules[field]}
                                                    label={`Set ${label} ${COLUMN_LABEL[field]}`}
                                                    done={set.done}
                                                    onCommit={(value) => updateValues(set.key, { [field]: value })}
                                                    onLeave={(event) => leaveField(set, event)}
                                                />
                                            </td>
                                        )
                                    })}
                                    <td className={styles.colCheck}>
                                        <button
                                            type="button"
                                            className={styles.checkBtn}
                                            aria-pressed={set.done}
                                            aria-label={
                                                set.done && set.autoTicked
                                                    ? `Set ${label} saved. Confirm`
                                                    : set.done
                                                      ? `Set ${label} done. Untick`
                                                      : `Tick set ${label}`
                                            }
                                            onClick={() => tick(set)}
                                        >
                                            <Icon icon={set.done ? "mdi:check-bold" : "mdi:check"} width={20} height={20} aria-hidden="true" />
                                        </button>
                                    </td>
                                </tr>
                                {menuFor === set.key && (
                                    <tr className={styles.menuRow}>
                                        <td colSpan={spec.columns.length + 3}>
                                            <button
                                                type="button"
                                                className={styles.deleteSet}
                                                onClick={() => {
                                                    setMenuFor(null)
                                                    removeSet(set.key)
                                                }}
                                            >
                                                <Icon icon="mdi:delete-outline" width={18} height={18} aria-hidden="true" />
                                                Delete set {label}
                                            </button>
                                        </td>
                                    </tr>
                                )}
                                {startLabel && !set.done && (
                                    <tr className={styles.menuRow}>
                                        <td colSpan={spec.columns.length + 3}>
                                            <button type="button" className={styles.startTimer} onClick={() => startFor(set)}>
                                                <Icon icon="mdi:timer-outline" width={20} height={20} aria-hidden="true" />
                                                {startLabel}
                                            </button>
                                        </td>
                                    </tr>
                                )}
                                {asking === set.key && spec.askAfter && !set.done && (
                                    <tr className={styles.menuRow} data-live-set={set.key}>
                                        <td colSpan={spec.columns.length + 3}>
                                            <div className={styles.ask}>
                                                <label htmlFor={`${inputId(set.key, spec.askAfter)}-ask`} className={styles.askLabel}>
                                                    {ASK_LABEL[spec.askAfter] ?? COLUMN_LABEL[spec.askAfter]}
                                                </label>
                                                <input
                                                    id={`${inputId(set.key, spec.askAfter)}-ask`}
                                                    className={styles.askInput}
                                                    {...{ [LIVE_INPUT_ATTR]: "" }}
                                                    inputMode="numeric"
                                                    enterKeyHint="done"
                                                    value={set.values[spec.askAfter] ?? ""}
                                                    onChange={(event) => {
                                                        const raw = event.target.value.replace(/[^\d]/g, "")
                                                        updateValues(set.key, { [spec.askAfter as SetField]: raw ? Number(raw) : null })
                                                    }}
                                                    onKeyDown={(event) => {
                                                        if (event.key === "Enter") tick(set)
                                                    }}
                                                    onBlur={(event) => leaveField(set, event)}
                                                />
                                                <button type="button" className={styles.timerPrimary} onClick={() => tick(set)}>
                                                    Done
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        )
                    })}
                </tbody>
            </table>

            <button
                type="button"
                className={styles.addSet}
                onClick={() => {
                    const message = addSet(exercise.key)
                    if (message) show({ title: message, variant: "error" })
                }}
            >
                <Icon icon="mdi:plus" width={18} height={18} aria-hidden="true" />
                Add set
            </button>
        </article>
    )
}
