"use client"

/** The log form's shared pieces: a labelled field, a chip row, a switch row. */

import { Icon } from "@iconify/react"

import PageSwitch from "@/features/orgPage/components/PageSwitch/PageSwitch"
import { keepFocusProps } from "@/shared/hooks/keepFocus"

import type { MatchEntryFormValues } from "../../types"
import styles from "./MatchEntrySheet.module.css"

export function FieldError({ children }: { children: React.ReactNode }) {
    return (
        <p className={styles.fieldErrorMsg} role="alert">
            <Icon icon="mdi:alert-circle-outline" width={12} height={12} aria-hidden="true" />
            {children}
        </p>
    )
}

export function Field({
    label,
    htmlFor,
    name,
    optional,
    error,
    hint,
    children,
}: {
    label: string
    htmlFor?: string
    /** Drives the scroll-to-first-error lookup on a failed submit. */
    name: keyof MatchEntryFormValues
    optional?: boolean
    error?: string
    hint?: string
    children: React.ReactNode
}) {
    const words = (
        <>
            {label}
            {optional && <span className={styles.fieldOptional}>optional</span>}
        </>
    )
    return (
        <div
            className={`${styles.field} ${error ? styles.fieldInvalid : ""}`}
            data-field={name}
        >
            {htmlFor ? (
                <label className={styles.fieldLabel} htmlFor={htmlFor}>
                    {words}
                </label>
            ) : (
                <span className={styles.fieldLabel}>{words}</span>
            )}
            {children}
            {error && <FieldError>{error}</FieldError>}
            {hint && !error && <p className={styles.fieldHint}>{hint}</p>}
        </div>
    )
}

/**
 * One choice out of a few, as chips. `clearable` makes a second tap on the
 * chosen one unset it: an optional answer you can give but never take back is a
 * trap.
 */
export function ChipGroup<Value extends string>({
    label,
    options,
    value,
    onChange,
    clearable,
    disabled,
}: {
    label: string
    options: { value: Value; label: string }[]
    value: Value | ""
    onChange: (next: Value | "") => void
    clearable?: boolean
    disabled?: boolean
}) {
    return (
        <div className={styles.chips} role="group" aria-label={label}>
            {options.map((option) => {
                const active = option.value === value
                return (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.chip} ${active ? styles.chipActive : ""}`}
                        disabled={disabled}
                        onClick={() => onChange(active && clearable ? "" : option.value)}
                    >
                        {option.label}
                    </button>
                )
            })}
        </div>
    )
}

/** Names the player has used before. Tapping one fills the field in. */
export function SuggestionChips({
    names,
    typed,
    onPick,
    disabled,
}: {
    names: string[]
    /** What is in the field now: narrows the row, and hides an exact match. */
    typed: string
    onPick: (name: string) => void
    disabled?: boolean
}) {
    const query = typed.trim().toLowerCase()
    const shown = names
        .filter((name) => {
            const key = name.toLowerCase()
            return !query || (key !== query && key.includes(query))
        })
        .slice(0, 6)
    if (shown.length === 0) return null

    return (
        <div className={styles.chips}>
            {shown.map((name) => (
                <button
                    key={name}
                    type="button"
                    className={styles.chip}
                    disabled={disabled}
                    {...keepFocusProps}
                    onClick={() => onPick(name)}
                >
                    {name}
                </button>
            ))}
        </div>
    )
}

export function SwitchRow({
    label,
    icon,
    checked,
    onChange,
    disabled,
}: {
    label: string
    icon: string
    checked: boolean
    onChange: (next: boolean) => void
    disabled?: boolean
}) {
    return (
        <div className={styles.switchRow}>
            <Icon icon={icon} width={18} height={18} aria-hidden="true" />
            <span className={styles.switchLabel}>{label}</span>
            <PageSwitch label={label} checked={checked} onChange={onChange} disabled={disabled} />
        </div>
    )
}
