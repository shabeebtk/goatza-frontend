"use client"

/**
 * The match day: two chips that cover almost every entry (a diary is written on
 * the way home or the next morning), and a third that opens the phone's own
 * date picker.
 *
 * The native input lies invisible over the third chip, because the browser
 * writes its value in its own locale: "12/19/2026" on a phone set to US English.
 * The chip says "Sat 19 Dec" whatever the phone is set to.
 */

import { Icon } from "@iconify/react"
import dayjs from "dayjs"
import { useFormContext, useWatch } from "react-hook-form"

import { formatMatchDay } from "../../matchDates"
import { todayIso, type MatchEntryFormValues } from "../../types"
import { Field } from "./fields"
import styles from "./MatchEntrySheet.module.css"

export default function DateField({ disabled }: { disabled: boolean }) {
    const {
        control,
        register,
        setValue,
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const date = useWatch({ control, name: "date" })
    const isFixture = useWatch({ control, name: "status" }) === "scheduled"

    const shortcuts = [
        { label: "Today", value: dayjs().format("YYYY-MM-DD") },
        isFixture
            ? { label: "Tomorrow", value: dayjs().add(1, "day").format("YYYY-MM-DD") }
            : { label: "Yesterday", value: dayjs().subtract(1, "day").format("YYYY-MM-DD") },
    ]
    const isShortcut = shortcuts.some((shortcut) => shortcut.value === date)

    return (
        <Field label="Date" name="date" htmlFor="match-date" error={errors.date?.message}>
            <div className={styles.chips}>
                {shortcuts.map((shortcut) => (
                    <button
                        key={shortcut.label}
                        type="button"
                        aria-pressed={date === shortcut.value}
                        className={`${styles.chip} ${date === shortcut.value ? styles.chipActive : ""}`}
                        disabled={disabled}
                        onClick={() =>
                            setValue("date", shortcut.value, {
                                shouldValidate: true,
                                shouldDirty: true,
                            })
                        }
                    >
                        {shortcut.label}
                    </button>
                ))}

                <span
                    className={`${styles.chip} ${styles.dateChip} ${
                        date && !isShortcut ? styles.chipActive : ""
                    }`}
                >
                    <Icon icon="mdi:calendar" width={14} height={14} aria-hidden="true" />
                    {formatMatchDay(date) || "Pick a date"}
                    <input
                        id="match-date"
                        type="date"
                        className={styles.dateNative}
                        disabled={disabled}
                        // A played match cannot be in the future.
                        max={isFixture ? undefined : todayIso()}
                        onClick={(event) => {
                            // Desktop only opens the picker from its own icon,
                            // which is invisible here.
                            try {
                                event.currentTarget.showPicker?.()
                            } catch {
                                // Already open, or not allowed: typing still works.
                            }
                        }}
                        {...register("date")}
                    />
                </span>
            </div>
        </Field>
    )
}
