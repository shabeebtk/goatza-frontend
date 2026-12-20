"use client"

/**
 * Who the player turned out for. One tap on a recent team or a club from their
 * career, or "+ Other team" to type one. Optional, and shown first, because it
 * is what makes a score read "Kochi United 3 – 1 Riverside".
 *
 * The form keeps ONE of two fields: a club from the career sets `career_entry`,
 * anything else sets `team_name`.
 */

import { useEffect, useState } from "react"
import { Icon } from "@iconify/react"
import { useFormContext, useWatch } from "react-hook-form"

import { MAX_TEAM_NAME_LENGTH, type MatchEntryFormValues } from "../../types"
import type { TeamChoice } from "./diaryHints"
import { Field } from "./fields"
import styles from "./MatchEntrySheet.module.css"

const isChosen = (choice: TeamChoice, careerEntry: string, teamName: string): boolean =>
    choice.careerEntry
        ? choice.careerEntry === careerEntry
        : !careerEntry && choice.name.toLowerCase() === teamName.trim().toLowerCase()

export default function TeamField({
    choices,
    disabled,
}: {
    choices: TeamChoice[]
    disabled: boolean
}) {
    const {
        control,
        register,
        setFocus,
        setValue,
        formState: { errors },
    } = useFormContext<MatchEntryFormValues>()
    const careerEntry = useWatch({ control, name: "career_entry" })
    const teamName = useWatch({ control, name: "team_name" })
    const [typing, setTyping] = useState(false)

    const picked = choices.some((choice) => isChosen(choice, careerEntry, teamName))
    // A name that is on no chip has to be somewhere the player can see it.
    const showInput = typing || choices.length === 0 || (teamName.trim() !== "" && !picked)

    // The field only appears because "+ Other team" asked for it.
    useEffect(() => {
        if (typing) setFocus("team_name")
    }, [typing, setFocus])

    const choose = (team: TeamChoice | null) => {
        setTyping(false)
        setValue("career_entry", team?.careerEntry ?? "", { shouldDirty: true })
        setValue("team_name", team && !team.careerEntry ? team.name : "", {
            shouldDirty: true,
            shouldValidate: true,
        })
    }

    return (
        <Field
            label="Your team"
            name="team_name"
            htmlFor={showInput ? "match-team" : undefined}
            optional
            error={errors.team_name?.message ?? errors.career_entry?.message}
        >
            {choices.length > 0 && (
                <div className={styles.chips} role="group" aria-label="Your teams">
                    {choices.map((choice) => {
                        const active = !typing && isChosen(choice, careerEntry, teamName)
                        return (
                            <button
                                key={choice.careerEntry || choice.name}
                                type="button"
                                aria-pressed={active}
                                className={`${styles.chip} ${active ? styles.chipActive : ""}`}
                                disabled={disabled}
                                onClick={() => choose(active ? null : choice)}
                            >
                                {choice.careerEntry && (
                                    <Icon
                                        icon="mdi:shield-outline"
                                        width={13}
                                        height={13}
                                        aria-hidden="true"
                                    />
                                )}
                                {choice.name}
                            </button>
                        )
                    })}
                    {!showInput && (
                        <button
                            type="button"
                            className={`${styles.chip} ${styles.chipAdd}`}
                            disabled={disabled}
                            onClick={() => {
                                choose(null)
                                setTyping(true)
                            }}
                        >
                            <Icon icon="mdi:plus" width={14} height={14} aria-hidden="true" />
                            Other team
                        </button>
                    )}
                </div>
            )}

            {showInput && (
                <input
                    id="match-team"
                    className={styles.input}
                    placeholder="Who did you play for?"
                    maxLength={MAX_TEAM_NAME_LENGTH}
                    autoComplete="off"
                    disabled={disabled}
                    {...register("team_name", {
                        // Typing a team is saying it isn't the linked club.
                        onChange: () => setValue("career_entry", "", { shouldDirty: true }),
                    })}
                />
            )}
        </Field>
    )
}
