"use client"

/**
 * Small controls every training screen shares: chips (one or many), a number
 * stepper, and a block that sits inside a SettingsSection card beside the
 * shared rows. Copied looks from SettingsMenu so the screens read as one app.
 */

import { useId, type ReactNode } from "react"
import { Icon } from "@iconify/react"

import styles from "./Controls.module.css"

export type ChipOption<T extends string = string> = {
    value: T
    label: string
    icon?: string
    disabled?: boolean
    hint?: string
}

/** Pick any number. `aria-pressed` toggles, so a screen reader hears each state. */
export function MultiChips<T extends string>({
    options,
    value,
    onChange,
    label,
    disabled = false,
}: {
    options: ChipOption<T>[]
    value: readonly T[]
    onChange: (next: T[]) => void
    label: string
    disabled?: boolean
}) {
    const toggle = (option: T) => {
        onChange(value.includes(option) ? value.filter((item) => item !== option) : [...value, option])
    }
    return (
        <div className={styles.chips} role="group" aria-label={label}>
            {options.map((option) => {
                const on = value.includes(option.value)
                return (
                    <button
                        key={option.value}
                        type="button"
                        className={styles.chip}
                        data-on={on ? "" : undefined}
                        aria-pressed={on}
                        disabled={disabled || option.disabled}
                        onClick={() => toggle(option.value)}
                        title={option.hint}
                    >
                        {on ? (
                            <Icon icon="mdi:check" width={16} height={16} aria-hidden="true" />
                        ) : option.icon ? (
                            <Icon icon={option.icon} width={16} height={16} aria-hidden="true" />
                        ) : null}
                        {option.label}
                    </button>
                )
            })}
        </div>
    )
}

/** Pick one. With `allowNone`, a second tap on the chosen chip clears it. */
export function SingleChips<T extends string>({
    options,
    value,
    onChange,
    label,
    disabled = false,
    allowNone = false,
}: {
    options: ChipOption<T>[]
    value: T | null
    onChange: (next: T | null) => void
    label: string
    disabled?: boolean
    allowNone?: boolean
}) {
    return (
        <div className={styles.chips} role="radiogroup" aria-label={label}>
            {options.map((option) => {
                const on = option.value === value
                return (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        className={styles.chip}
                        data-on={on ? "" : undefined}
                        aria-checked={on}
                        disabled={disabled || option.disabled}
                        onClick={() => onChange(on && allowNone ? null : option.value)}
                        title={option.hint}
                    >
                        {option.icon && <Icon icon={option.icon} width={16} height={16} aria-hidden="true" />}
                        {option.label}
                    </button>
                )
            })}
        </div>
    )
}

/** − value + with a live label. Buttons stop at min and max. */
export function Stepper({
    value,
    min,
    max,
    step = 1,
    onChange,
    label,
    format,
    disabled = false,
}: {
    value: number
    min: number
    max: number
    step?: number
    onChange: (next: number) => void
    label: string
    format?: (value: number) => string
    disabled?: boolean
}) {
    const text = format ? format(value) : String(value)
    return (
        <div className={styles.stepper} role="group" aria-label={label}>
            <button
                type="button"
                className={styles.stepBtn}
                onClick={() => onChange(Math.max(min, value - step))}
                disabled={disabled || value <= min}
                aria-label={`Fewer: ${label}`}
            >
                <Icon icon="mdi:minus" width={20} height={20} aria-hidden="true" />
            </button>
            <span className={styles.stepValue} aria-live="polite">
                {text}
            </span>
            <button
                type="button"
                className={styles.stepBtn}
                onClick={() => onChange(Math.min(max, value + step))}
                disabled={disabled || value >= max}
                aria-label={`More: ${label}`}
            >
                <Icon icon="mdi:plus" width={20} height={20} aria-hidden="true" />
            </button>
        </div>
    )
}

/** A labelled block inside a settings card, beside SettingsMenu's rows. */
export function SettingsBlock({
    label,
    hint,
    icon,
    children,
}: {
    label: string
    hint?: ReactNode
    icon?: string
    children: ReactNode
}) {
    const id = useId()
    return (
        <div className={styles.block} aria-labelledby={id} role="group">
            <div className={styles.blockHead}>
                {icon && (
                    <span className={styles.blockIcon} aria-hidden="true">
                        <Icon icon={icon} width={20} height={20} />
                    </span>
                )}
                <span className={styles.blockLabel} id={id}>
                    {label}
                </span>
            </div>
            {children}
            {hint && <p className={styles.blockHint}>{hint}</p>}
        </div>
    )
}

/** A calm "couldn't load" with a retry, used by every training screen. */
export function RetryState({
    message,
    onRetry,
    icon = "mdi:cloud-off-outline",
}: {
    message: string
    onRetry?: () => void
    icon?: string
}) {
    return (
        <div className={styles.retry} role="status">
            <Icon icon={icon} width={28} height={28} aria-hidden="true" />
            <p className={styles.retryText}>{message}</p>
            {onRetry && (
                <button type="button" className={styles.retryBtn} onClick={onRetry}>
                    Try again
                </button>
            )}
        </div>
    )
}
