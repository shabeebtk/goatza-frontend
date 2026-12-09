"use client"

/**
 * Settings → Training.
 *
 * Built from the shared SettingsSection / SettingsToggleRow / SettingsChoiceRow
 * pieces, plus training's chip blocks, so it reads like every other settings
 * screen. Every change is an optimistic PATCH: the screen moves at once and a
 * refusal puts it back with a toast (useUpdateTrainingSettings).
 *
 * Reminder times are in the player's TRAINING zone (settings.timezone), not
 * the phone's: the server sends them in it. When the phone is somewhere else
 * the screen offers to switch.
 */

import { useEffect, useMemo, useRef, useState } from "react"

import { BackHeader, Select } from "@/shared/components/ui"
import {
    SettingsChoiceRow,
    SettingsSection,
    SettingsToggleRow,
} from "@/features/settings/components/SettingsMenu/SettingsMenu"

import { useTrainingCatalog, useTrainingSettings, useUpdateTrainingSettings } from "../../hooks/useTraining"
import { getTrainingErrorMessage, isTrainingNoResponse } from "../../trainingErrors"
import type { TrainingSettingsPatch } from "../../types"
import { deviceTimeZone } from "../../utils/localDate"
import {
    coversAny,
    playerSportIds,
    REST_CHOICES,
    reminderTimeOptions,
    WEEKDAYS,
} from "../../utils/settingsOptions"
import { MultiChips, RetryState, SettingsBlock, SingleChips, Stepper } from "../Controls/Controls"
import styles from "./TrainingSettingsPage.module.css"

const NOT_SET = "__none__"
const GOAL_COMMIT_MS = 600

const restLabel = (seconds: number) => (seconds < 60 ? `${seconds} s` : seconds % 60 === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`)

export default function TrainingSettingsPage() {
    const settingsQuery = useTrainingSettings()
    const catalogQuery = useTrainingCatalog()
    const update = useUpdateTrainingSettings()

    const settings = settingsQuery.data
    const catalog = catalogQuery.data

    // Read once in the browser (this page never renders on the server: the
    // players-only guard waits for the session). No vibrate on iPhone.
    const [canVibrate] = useState(
        () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
    )
    const [phoneZone] = useState<string | null>(() => (typeof window === "undefined" ? null : deviceTimeZone()))

    // The weekly goal is a stepper: commit once the taps stop.
    const [goalDraft, setGoalDraft] = useState<number | null>(null)
    const goalTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(() => () => {
        if (goalTimer.current) clearTimeout(goalTimer.current)
    }, [])

    const save = (patch: TrainingSettingsPatch) => update.mutate(patch)

    const sportIds = playerSportIds(catalog)
    // Cheap: a few dozen rows, filtered to the player's sports.
    const goals = (catalog?.goals ?? [])
        .filter((row) => coversAny(row, sportIds))
        .map((row) => ({ value: row.key, label: row.name }))
    const equipment = (catalog?.equipment ?? [])
        .filter((row) => coversAny(row, sportIds))
        .map((row) => ({ value: row.key, label: row.name, icon: row.icon || undefined }))
    const timeOptions = useMemo(() => reminderTimeOptions(settings?.reminder_time), [settings?.reminder_time])

    if (settingsQuery.error && !settings) {
        return (
            <div className={styles.page}>
                <BackHeader title="Training" fallback="/settings" />
                <RetryState
                    message={
                        isTrainingNoResponse(settingsQuery.error)
                            ? "Couldn't load your training settings. Check your connection."
                            : getTrainingErrorMessage(settingsQuery.error, "Couldn't load your training settings.")
                    }
                    onRetry={() => void settingsQuery.refetch()}
                />
            </div>
        )
    }

    if (!settings) {
        return (
            <div className={styles.page} aria-busy="true">
                <BackHeader title="Training" fallback="/settings" />
                <span className={styles.skeleton} data-tall="" aria-hidden="true" />
                <span className={styles.skeleton} aria-hidden="true" />
                <span className={styles.skeleton} aria-hidden="true" />
            </div>
        )
    }

    const weeklyGoal = goalDraft ?? settings.weekly_goal
    const remindersOff = !settings.reminders_enabled
    const zoneDiffers = Boolean(phoneZone && phoneZone !== settings.timezone)

    return (
        <div className={styles.page}>
            <BackHeader title="Training" fallback="/settings" />

            <SettingsSection title="Your training">
                <SettingsBlock label="Goals" icon="mdi:target" hint="We use these to suggest routines.">
                    {goals.length ? (
                        <MultiChips
                            label="Goals"
                            options={goals}
                            value={settings.goals}
                            onChange={(next) => save({ goals: next })}
                        />
                    ) : (
                        <span className={styles.muted}>Loading…</span>
                    )}
                </SettingsBlock>
                <SettingsBlock label="Where you train" icon="mdi:map-marker-outline">
                    <MultiChips
                        label="Where you train"
                        options={(catalog?.spaces ?? []).map((row) => ({ value: row.key, label: row.label }))}
                        value={settings.spaces}
                        onChange={(next) => save({ spaces: next })}
                    />
                </SettingsBlock>
                <SettingsBlock label="Equipment you have" icon="mdi:dumbbell">
                    <MultiChips
                        label="Equipment you have"
                        options={equipment}
                        value={settings.equipment}
                        onChange={(next) => save({ equipment: next })}
                    />
                </SettingsBlock>
                <SettingsBlock label="Weekly goal" icon="mdi:calendar-check-outline">
                    <Stepper
                        label="Weekly goal"
                        value={weeklyGoal}
                        min={1}
                        max={7}
                        format={(n) => `${n} ${n === 1 ? "session" : "sessions"} a week`}
                        onChange={(next) => {
                            setGoalDraft(next)
                            if (goalTimer.current) clearTimeout(goalTimer.current)
                            goalTimer.current = setTimeout(() => {
                                save({ weekly_goal: next })
                                setGoalDraft(null)
                            }, GOAL_COMMIT_MS)
                        }}
                    />
                </SettingsBlock>
                <SettingsBlock label="Session length" icon="mdi:timer-outline">
                    <SingleChips
                        label="Session length"
                        options={(catalog?.session_minutes ?? [15, 30, 45, 60, 90]).map((n) => ({ value: String(n), label: `${n} min` }))}
                        value={String(settings.session_minutes)}
                        onChange={(next) => next && save({ session_minutes: Number(next) })}
                    />
                </SettingsBlock>
                <SettingsBlock label="Season" icon="mdi:calendar-range">
                    <SingleChips
                        label="Season"
                        options={[
                            ...(catalog?.season_phases ?? []).map((row) => ({ value: row.key, label: row.label })),
                            { value: NOT_SET, label: "Not set" },
                        ]}
                        value={settings.season_phase || NOT_SET}
                        onChange={(next) => save({ season_phase: !next || next === NOT_SET ? "" : next })}
                    />
                </SettingsBlock>
            </SettingsSection>

            <SettingsSection title="Units">
                <SettingsChoiceRow
                    icon="mdi:weight-kilogram"
                    label="Weight"
                    value={settings.units_weight}
                    options={[
                        { value: "kg", label: "kg", icon: "mdi:weight-kilogram" },
                        { value: "lb", label: "lb", icon: "mdi:weight-pound" },
                    ]}
                    onChange={(next) => save({ units_weight: next })}
                />
                <SettingsChoiceRow
                    icon="mdi:map-marker-distance"
                    label="Distance"
                    value={settings.units_distance}
                    options={[
                        { value: "metric", label: "Metres", icon: "mdi:ruler" },
                        { value: "imperial", label: "Yards", icon: "mdi:ruler" },
                    ]}
                    onChange={(next) => save({ units_distance: next })}
                />
            </SettingsSection>

            <SettingsSection title="During a session">
                <SettingsBlock label="Rest between sets" icon="mdi:timer-sand">
                    <SingleChips
                        label="Rest between sets"
                        options={REST_CHOICES.map((n) => ({ value: String(n), label: restLabel(n) }))}
                        value={String(settings.rest_default_seconds)}
                        onChange={(next) => next && save({ rest_default_seconds: Number(next) })}
                    />
                </SettingsBlock>
                <SettingsToggleRow
                    icon="mdi:volume-high"
                    label="Sound"
                    description="A beep when a timer or a rest ends."
                    checked={settings.sound}
                    onChange={(next) => save({ sound: next })}
                />
                {canVibrate && (
                    <SettingsToggleRow
                        icon="mdi:vibrate"
                        label="Vibration"
                        description="A buzz when a timer or a rest ends."
                        checked={settings.vibration}
                        onChange={(next) => save({ vibration: next })}
                    />
                )}
                <SettingsToggleRow
                    icon="mdi:account-voice"
                    label="Voice countdown"
                    description={'Says "3, 2, 1, Go" before a timed set.'}
                    checked={settings.voice_countdown}
                    onChange={(next) => save({ voice_countdown: next })}
                />
            </SettingsSection>

            <SettingsSection title="Reminders">
                <SettingsToggleRow
                    icon="mdi:bell-outline"
                    label="Remind me to train"
                    description="Skipped on a day you've already trained."
                    checked={settings.reminders_enabled}
                    onChange={(next) => save({ reminders_enabled: next })}
                />
                <SettingsBlock
                    label="Days"
                    icon="mdi:calendar-week"
                    hint={
                        <>
                            Times are in {settings.timezone}.
                            {zoneDiffers && phoneZone && (
                                <>
                                    {" "}
                                    <button
                                        type="button"
                                        className={styles.linkBtn}
                                        onClick={() => save({ timezone: phoneZone })}
                                    >
                                        Use this phone&apos;s time zone ({phoneZone})
                                    </button>
                                </>
                            )}
                        </>
                    }
                >
                    <MultiChips
                        label="Reminder days"
                        disabled={remindersOff}
                        options={WEEKDAYS.map((day) => ({ value: String(day.value), label: day.short, hint: day.label }))}
                        value={settings.reminder_days.map(String)}
                        onChange={(next) =>
                            save({ reminder_days: next.map(Number).sort((a, b) => a - b) })
                        }
                    />
                    <div className={styles.timeRow}>
                        <Select
                            label="Time"
                            options={timeOptions}
                            value={settings.reminder_time}
                            onChange={(next: string) => save({ reminder_time: next })}
                            disabled={remindersOff}
                            sheetTitle="Reminder time"
                        />
                    </div>
                </SettingsBlock>
            </SettingsSection>

            <SettingsSection title="Streak">
                <SettingsToggleRow
                    icon="mdi:fire"
                    label="Streak reminder"
                    description="A nudge on Sunday evening when your streak needs this week."
                    checked={settings.streak_nudge}
                    onChange={(next) => save({ streak_nudge: next })}
                />
            </SettingsSection>

            <SettingsSection title="Privacy">
                <SettingsToggleRow
                    icon="mdi:account-eye-outline"
                    label="Show training on my profile"
                    description="Sessions per week and your streak. Never your sessions or notes."
                    checked={settings.show_on_profile}
                    onChange={(next) => save({ show_on_profile: next })}
                />
            </SettingsSection>

            <p className={styles.footnote}>
                A week counts towards your streak when you train or play a logged match.
            </p>
        </div>
    )
}
