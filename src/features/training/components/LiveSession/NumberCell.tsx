"use client"

/**
 * One number box in the set table. It keeps what is being typed ("62.")
 * while the store holds the number (in kg, metres, seconds), and follows the
 * store when something else writes it (Previous, a timer). Enter moves to the
 * next box on the screen.
 */

import { useState, type FocusEvent } from "react"

import type { MeasureField, SetField, Units } from "../../types"
import { fieldInputMode, fromInputText, toInputText } from "../../utils/fieldInput"
import styles from "./LiveSession.module.css"

export const LIVE_INPUT_ATTR = "data-live-input"

export const focusNextLiveInput = (from: HTMLElement) => {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(`input[${LIVE_INPUT_ATTR}]`))
    const index = inputs.indexOf(from as HTMLInputElement)
    const next = inputs[index + 1]
    if (next) next.focus()
    else from.blur()
}

export default function NumberCell({
    id,
    field,
    value,
    placeholder,
    units,
    rule,
    label,
    done,
    onCommit,
    onLeave,
}: {
    id: string
    field: SetField
    value: number | null
    placeholder: string
    units: Units
    rule: MeasureField | undefined
    label: string
    done: boolean
    onCommit: (value: number | null) => void
    /** The field was left (blur) — where the card auto-ticks the set. */
    onLeave?: (event: FocusEvent<HTMLInputElement>) => void
}) {
    const [text, setText] = useState(() => toInputText(field, value, units))
    const [seen, setSeen] = useState(value)

    // Written from elsewhere: show it. (Adjusting state while rendering, not
    // in an effect: React re-renders this cell straight away.)
    if (value !== seen) {
        setSeen(value)
        setText(toInputText(field, value, units))
    }

    return (
        <input
            id={id}
            className={styles.cellInput}
            data-done={done ? "" : undefined}
            {...{ [LIVE_INPUT_ATTR]: "" }}
            inputMode={fieldInputMode(field, rule, units)}
            enterKeyHint="next"
            autoComplete="off"
            value={text}
            placeholder={placeholder}
            aria-label={label}
            onChange={(event) => {
                const next = event.target.value
                setText(next)
                const parsed = fromInputText(field, next, units)
                if (parsed === null || !Number.isNaN(parsed)) {
                    setSeen(parsed)
                    onCommit(parsed)
                }
            }}
            onBlur={(event) => {
                setText(toInputText(field, value, units))
                onLeave?.(event)
            }}
            onKeyDown={(event) => {
                if (event.key === "Enter") {
                    event.preventDefault()
                    focusNextLiveInput(event.currentTarget)
                }
            }}
        />
    )
}
