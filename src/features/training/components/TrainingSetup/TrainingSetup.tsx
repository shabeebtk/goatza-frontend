"use client"

/**
 * /training/setup: three short steps, then the training home.
 *
 *   1. Goals and season
 *   2. Where you train and what you have ("Ball" preselected for a footballer)
 *   3. Weekly goal, session length, reminders
 *
 * Nothing is sent until Finish: ONE PATCH with everything, `onboarded: true`
 * and this phone's time zone, then /training (replace, so back does not
 * reopen an emptied setup). "Skip for now" sends only `onboarded: true`.
 *
 * A focused route (focusedRoutes.ts): no tab bar under the sticky footer.
 */

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"
import { useSmartBack } from "@/shared/hooks/useSmartBack"

import { useTrainingCatalog, useTrainingSettings, useUpdateTrainingSettings } from "../../hooks/useTraining"
import type { TrainingSettingsPatch } from "../../types"
import { deviceTimeZone, FALLBACK_TIME_ZONE } from "../../utils/localDate"
import {
    coversAny,
    defaultEquipmentFor,
    playerSportIds,
    reminderTimeOptions,
    WEEKDAYS,
} from "../../utils/settingsOptions"
import { MultiChips, RetryState, SingleChips, Stepper } from "../Controls/Controls"
import { Select } from "@/shared/components/ui"
import styles from "./TrainingSetup.module.css"

type Draft = {
    goals: string[]
    season_phase: string
    spaces: string[]
    equipment: string[]
    weekly_goal: number
    session_minutes: number
    reminders_enabled: boolean
    reminder_days: number[]
    reminder_time: string
}

const STEPS = [
    { title: "What are you training for?", hint: "Pick as many as you like." },
    { title: "Where do you train?", hint: "We'll suggest drills that fit your space and kit." },
    { title: "Your week", hint: "A goal you can keep beats a goal you can't." },
] as const

const NOT_SET = "__none__"

export default function TrainingSetup() {
    const router = useRouter()
    const leave = useSmartBack("/training")
    const catalogQuery = useTrainingCatalog()
    const settingsQuery = useTrainingSettings()
    const update = useUpdateTrainingSettings()

    const catalog = catalogQuery.data
    const [step, setStep] = useState(0)
    const [edited, setEdited] = useState<Draft | null>(null)
    const headingRef = useRef<HTMLHeadingElement>(null)

    // Until the first change, the draft is what is saved (else sensible starts).
    const seed: Draft | null =
        catalog && settingsQuery.data
            ? {
                  goals: settingsQuery.data.goals,
                  season_phase: settingsQuery.data.season_phase,
                  spaces: settingsQuery.data.spaces,
                  equipment: settingsQuery.data.equipment.length
                      ? settingsQuery.data.equipment
                      : defaultEquipmentFor(catalog),
                  weekly_goal: settingsQuery.data.weekly_goal,
                  session_minutes: settingsQuery.data.session_minutes,
                  reminders_enabled: settingsQuery.data.reminders_enabled,
                  reminder_days: settingsQuery.data.reminder_days,
                  reminder_time: settingsQuery.data.reminder_time,
              }
            : null
    const draft = edited ?? seed

    // Every step change puts the reader at the top, on the step's heading.
    useEffect(() => {
        window.scrollTo({ top: 0 })
        headingRef.current?.focus({ preventScroll: true })
    }, [step])

    const set = (patch: Partial<Draft>) => {
        if (draft) setEdited({ ...draft, ...patch })
    }

    const finish = async () => {
        if (!draft || update.isPending) return
        const body: TrainingSettingsPatch = {
            ...draft,
            onboarded: true,
            timezone: deviceTimeZone() ?? FALLBACK_TIME_ZONE,
        }
        try {
            await update.mutateAsync(body)
            router.replace("/training")
        } catch {
            // The hook has toasted; the answers stay on screen.
        }
    }

    const skip = async () => {
        if (update.isPending) return
        try {
            await update.mutateAsync({ onboarded: true })
            router.replace("/training")
        } catch {
            // Toasted by the hook.
        }
    }

    const back = () => (step === 0 ? leave() : setStep((current) => current - 1))
    const next = () => (step === STEPS.length - 1 ? void finish() : setStep((current) => current + 1))

    const failed = (catalogQuery.error && !catalog) || (settingsQuery.error && !settingsQuery.data)
    const sportIds = playerSportIds(catalog)

    return (
        <div className={styles.screen}>
            <header className={styles.header}>
                <div className={styles.headerRow}>
                    <button type="button" className={styles.iconBtn} onClick={back} aria-label={step === 0 ? "Close" : "Back"}>
                        <Icon icon={step === 0 ? "mdi:close" : "mdi:arrow-left"} width={22} height={22} />
                    </button>
                    <span className={styles.stepCount}>
                        Step {step + 1} of {STEPS.length}
                    </span>
                    <button type="button" className={styles.skipBtn} onClick={() => void skip()} disabled={update.isPending}>
                        Skip for now
                    </button>
                </div>
                <div
                    className={styles.progress}
                    role="progressbar"
                    aria-label="Setup progress"
                    aria-valuemin={1}
                    aria-valuemax={STEPS.length}
                    aria-valuenow={step + 1}
                >
                    <span className={styles.progressFill} style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
                </div>
            </header>

            <main className={styles.body}>
                <h1 className={styles.title} ref={headingRef} tabIndex={-1}>
                    {STEPS[step].title}
                </h1>
                <p className={styles.hint}>{STEPS[step].hint}</p>

                {failed ? (
                    <RetryState
                        message="Couldn't load the setup. Check your connection."
                        onRetry={() => {
                            void catalogQuery.refetch()
                            void settingsQuery.refetch()
                        }}
                    />
                ) : !draft || !catalog ? (
                    <div className={styles.loading} aria-busy="true">
                        <span className={styles.skeleton} />
                        <span className={styles.skeleton} />
                    </div>
                ) : step === 0 ? (
                    <>
                        <section className={styles.group}>
                            <h2 className={styles.groupTitle}>Goals</h2>
                            <MultiChips
                                label="Goals"
                                options={catalog.goals.filter((row) => coversAny(row, sportIds)).map((row) => ({ value: row.key, label: row.name }))}
                                value={draft.goals}
                                onChange={(goals) => set({ goals })}
                            />
                        </section>
                        <section className={styles.group}>
                            <h2 className={styles.groupTitle}>Where are you in the season?</h2>
                            <SingleChips
                                label="Season"
                                options={[
                                    ...catalog.season_phases.map((row) => ({ value: row.key, label: row.label })),
                                    { value: NOT_SET, label: "Not set" },
                                ]}
                                value={draft.season_phase || NOT_SET}
                                onChange={(value) => set({ season_phase: !value || value === NOT_SET ? "" : value })}
                            />
                        </section>
                    </>
                ) : step === 1 ? (
                    <>
                        <section className={styles.group}>
                            <h2 className={styles.groupTitle}>Spaces</h2>
                            <MultiChips
                                label="Where you train"
                                options={catalog.spaces.map((row) => ({ value: row.key, label: row.label }))}
                                value={draft.spaces}
                                onChange={(spaces) => set({ spaces })}
                            />
                        </section>
                        <section className={styles.group}>
                            <h2 className={styles.groupTitle}>Equipment</h2>
                            <MultiChips
                                label="Equipment you have"
                                options={catalog.equipment
                                    .filter((row) => coversAny(row, sportIds))
                                    .map((row) => ({ value: row.key, label: row.name, icon: row.icon || undefined }))}
                                value={draft.equipment}
                                onChange={(equipment) => set({ equipment })}
                            />
                        </section>
                    </>
                ) : (
                    <>
                        <section className={styles.group}>
                            <h2 className={styles.groupTitle}>Weekly goal</h2>
                            <Stepper
                                label="Weekly goal"
                                value={draft.weekly_goal}
                                min={1}
                                max={7}
                                format={(n) => `${n} ${n === 1 ? "session" : "sessions"} a week`}
                                onChange={(weekly_goal) => set({ weekly_goal })}
                            />
                        </section>
                        <section className={styles.group}>
                            <h2 className={styles.groupTitle}>Session length</h2>
                            <SingleChips
                                label="Session length"
                                options={catalog.session_minutes.map((n) => ({ value: String(n), label: `${n} min` }))}
                                value={String(draft.session_minutes)}
                                onChange={(value) => value && set({ session_minutes: Number(value) })}
                            />
                        </section>
                        <section className={styles.group}>
                            <div className={styles.switchRow}>
                                <h2 className={styles.groupTitle} id="setup-reminders">
                                    Remind me to train
                                </h2>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={draft.reminders_enabled}
                                    aria-labelledby="setup-reminders"
                                    className={styles.switch}
                                    data-on={draft.reminders_enabled ? "" : undefined}
                                    onClick={() => set({ reminders_enabled: !draft.reminders_enabled })}
                                >
                                    <span className={styles.switchThumb} />
                                </button>
                            </div>
                            {draft.reminders_enabled && (
                                <>
                                    <MultiChips
                                        label="Reminder days"
                                        options={WEEKDAYS.map((day) => ({ value: String(day.value), label: day.short, hint: day.label }))}
                                        value={draft.reminder_days.map(String)}
                                        onChange={(days) => set({ reminder_days: days.map(Number).sort((a, b) => a - b) })}
                                    />
                                    <div className={styles.timeRow}>
                                        <Select
                                            label="Time"
                                            options={reminderTimeOptions(draft.reminder_time)}
                                            value={draft.reminder_time}
                                            onChange={(reminder_time: string) => set({ reminder_time })}
                                            sheetTitle="Reminder time"
                                        />
                                    </div>
                                </>
                            )}
                        </section>
                    </>
                )}
            </main>

            <footer className={styles.footer}>
                <Button variant="outline" className={styles.footerBack} onClick={back} disabled={update.isPending}>
                    Back
                </Button>
                {/* Not fullWidth: width 100% beside Back overflowed (see .footerNext). */}
                <Button
                    variant="brand"
                    className={styles.footerNext}
                    onClick={next}
                    disabled={!draft || Boolean(failed)}
                    loading={update.isPending && step === STEPS.length - 1}
                >
                    {step === STEPS.length - 1 ? "Finish" : "Next"}
                </Button>
            </footer>
        </div>
    )
}
