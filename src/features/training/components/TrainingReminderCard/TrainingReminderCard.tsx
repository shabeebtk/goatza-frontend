"use client"

/**
 * Settings → Notifications → Training reminders, for a player acting as
 * themselves (beside Trial alerts). The two switches are optimistic: the
 * settings mutation moves the cache at once, and a refusal puts it back and
 * toasts. The days and time are changed on /settings/training.
 */

import { SettingsRow, SettingsSection, SettingsToggleRow } from "@/features/settings/components/SettingsMenu/SettingsMenu"
import Button from "@/shared/components/ui/Button/Button"

import { useTrainingSettings, useUpdateTrainingSettings } from "../../hooks/useTraining"
import { formatReminderDays, formatReminderTime } from "../../utils/settingsOptions"
import styles from "./TrainingReminderCard.module.css"

export default function TrainingReminderCard() {
    const { data, isLoading, isError, refetch, isRefetching } = useTrainingSettings()
    const update = useUpdateTrainingSettings()

    let body
    if (isLoading) {
        body = <div className={styles.skeleton} aria-hidden="true" data-testid="training-reminders-skeleton" />
    } else if (isError || !data) {
        body = (
            <div className={styles.block} role="alert">
                <p className={styles.note}>Couldn&apos;t load your training reminders.</p>
                <Button variant="outline" size="sm" onClick={() => refetch()} loading={isRefetching}>
                    Try again
                </Button>
            </div>
        )
    } else {
        body = (
            <>
                <SettingsToggleRow
                    icon="mdi:alarm"
                    label="Training reminders"
                    description="A nudge on the days you train"
                    checked={data.reminders_enabled}
                    onChange={(next) => update.mutate({ reminders_enabled: next })}
                />
                <SettingsRow
                    href="/settings/training"
                    icon="mdi:calendar-clock-outline"
                    label="When"
                    description={`${formatReminderDays(data.reminder_days)} at ${formatReminderTime(data.reminder_time)}`}
                />
                <SettingsToggleRow
                    icon="mdi:fire"
                    label="Streak reminder"
                    description="When your weekly streak is about to end"
                    checked={data.streak_nudge}
                    onChange={(next) => update.mutate({ streak_nudge: next })}
                />
            </>
        )
    }

    return <SettingsSection title="Training reminders">{body}</SettingsSection>
}
