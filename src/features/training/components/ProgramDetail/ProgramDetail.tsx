"use client"

/**
 * /training/programs/[id]: one program. What it is (tags, summary, the
 * description's paragraphs), the player's progress while following it, and
 * its weeks: each a collapsible list of days (the current week open), each
 * day with its state as an icon AND a word, linking to its routine.
 *
 * The footer does one thing at a time:
 * - not following it: "Start program". A Pro program opens the upgrade sheet
 *   instead. Following another one: "Switch?" (that one's progress is kept).
 * - following it: "Start Day 2: Title" (useStartSession, which fetches the
 *   day's routine first), and ⋯ → Skip this day / Leave program, each asked.
 * - completed: "Start again", and when.
 */

import { useState } from "react"
import Link from "next/link"
import { Icon } from "@iconify/react"

import ProBadge from "@/features/plans/components/ProBadge/ProBadge"
import { badgeToastTitle } from "@/features/badges/badgeFormat"
import { useMarkBadgesSeen } from "@/features/badges/hooks/useBadges"
import { BackHeader, Button } from "@/shared/components/ui"
import ConfirmDialog from "@/shared/components/ui/ConfirmDialog/ConfirmDialog"
import { useToast } from "@/shared/components/ui/Toast/Toast"
import { whenHistorySettled } from "@/shared/hooks/useBackToClose"
import { OverlayPresence } from "@/shared/components/ui/Overlay"

import { useLeaveProgram, useProgram, useSkipProgramDay, useStartProgram, useTrainingCatalog } from "../../hooks/useTraining"
import { useStartSession } from "../../hooks/useStartSession"
import { useTrainingUnits } from "../../hooks/useTrainingUnits"
import { useTrainingUpgrade } from "../../hooks/useTrainingUpgrade"
import {
    getTrainingErrorMessage,
    isPlanRefusal,
    isTrainingNotFound,
    programActiveOf,
} from "../../trainingErrors"
import type { ActiveProgram, Catalog, ProgramDay, ProgramDetail as Program, ProgramWeek } from "../../types"
import { equipmentLabel, levelLabel, spaceLabel } from "../../utils/catalogLabels"
import { plural } from "../../utils/format"
import { trainingTimeZone } from "../../utils/localDate"
import {
    completedLabel,
    currentWeekNumber,
    findProgramDay,
    paragraphs,
    programDayLabel,
    programDayState,
    programProgressLabel,
    programProgressValue,
    programStatus,
} from "../../utils/programs"
import { RetryState } from "../Controls/Controls"
import { ProgramBar } from "../ProgramCard/ProgramCard"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import styles from "./ProgramDetail.module.css"

export function programTags(program: Program, catalog: Catalog | undefined): string[] {
    const sports = catalog?.sports ?? []
    const sportNames =
        sports.length > 1
            ? program.sport_ids.map((id) => sports.find((sport) => sport.id === id)?.name).filter(Boolean)
            : []
    return [
        program.level ? levelLabel(catalog, program.level) : null,
        `${program.weeks_count} ${plural(program.weeks_count, "week")}`,
        `${program.days_per_week} ${plural(program.days_per_week, "day")} a week`,
        program.estimated_minutes ? `~${program.estimated_minutes} min a day` : null,
        ...program.equipment.map((key) => equipmentLabel(catalog, key)),
        ...program.spaces.map((key) => spaceLabel(catalog, key)),
        ...sportNames,
    ].filter((tag): tag is string => Boolean(tag))
}

export default function ProgramDetail({ programId }: { programId: string }) {
    const query = useProgram(programId)

    if (query.isPending) {
        return (
            <div className={styles.page}>
                <BackHeader title="Program" fallback="/training/programs" />
                <div className={styles.body} aria-busy="true">
                    <div className={styles.skeleton} data-size="title" />
                    <div className={styles.skeleton} data-size="row" />
                    <div className={styles.skeleton} data-size="row" />
                    <div className={styles.skeleton} data-size="row" />
                </div>
            </div>
        )
    }

    if (query.isError || !query.data) {
        return (
            <div className={styles.page}>
                <BackHeader title="Program" fallback="/training/programs" />
                <div className={styles.body}>
                    {isTrainingNotFound(query.error) ? (
                        <div className={styles.empty}>
                            <Icon icon="mdi:calendar-remove-outline" width={32} height={32} aria-hidden="true" />
                            <p>This program isn&apos;t available.</p>
                            <Button as="a" href="/training/programs" variant="outline" size="sm">
                                See all programs
                            </Button>
                        </div>
                    ) : (
                        <RetryState
                            message={getTrainingErrorMessage(query.error, "Couldn't load this program.")}
                            onRetry={() => void query.refetch()}
                        />
                    )}
                </div>
            </div>
        )
    }

    return <ProgramPage program={query.data} />
}

function ProgramPage({ program }: { program: Program }) {
    const { show } = useToast()
    const { data: catalog } = useTrainingCatalog()
    const { settings, today } = useTrainingUnits()
    const upgrade = useTrainingUpgrade()
    const startProgram = useStartProgram()
    const skip = useSkipProgramDay()
    const leave = useLeaveProgram()
    const start = useStartSession()
    const { mutate: markBadgesSeen } = useMarkBadgesSeen()

    const [menuOpen, setMenuOpen] = useState(false)
    const [switchFrom, setSwitchFrom] = useState<ActiveProgram | null>(null)
    const [confirm, setConfirm] = useState<"skip" | "leave" | null>(null)
    // A week the player opened or closed keeps their choice; the rest follow the current day.
    const [toggled, setToggled] = useState<Record<number, boolean>>({})

    const status = programStatus(program)
    const enrollment = program.enrollment
    const current = status === "active" ? enrollment?.current_day ?? null : null
    const currentFound = current ? findProgramDay(program, current.id) : null
    const openWeek = status === "active" ? currentWeekNumber(program) : null
    const tags = programTags(program, catalog)
    const description = paragraphs(program.description)
    const finishedOn = status === "completed" ? completedLabel(enrollment?.completed_at, trainingTimeZone(settings), today) : null

    const begin = (switchTo = false) => {
        if (program.locked) {
            upgrade("library")
            return
        }
        if (startProgram.isPending) return
        startProgram.mutate(
            { id: program.id, switch: switchTo },
            {
                onSuccess: () => show({ title: "Program started", variant: "success" }),
                onError: (error) => {
                    const active = programActiveOf(error)
                    if (active) {
                        setSwitchFrom(active)
                        return
                    }
                    if (isPlanRefusal(error)) return
                    show({ title: getTrainingErrorMessage(error, "Couldn't start this program."), variant: "error" })
                },
            }
        )
    }

    const trainDay = () => {
        if (!current || !currentFound) return
        const { day } = currentFound
        if (day.routine.locked && day.routine.available) {
            upgrade("library")
            return
        }
        void start.startProgramDay(
            { name: program.name },
            { id: current.id, week: current.week, order: current.order, routineId: day.routine.id, available: day.routine.available }
        )
    }

    const onSkip = () => {
        if (skip.isPending) return
        skip.mutate(program.id, {
            onSuccess: (answer) => {
                setConfirm(null)
                const finished = answer.summary.completed
                const earned = answer.new_badges
                if (earned.length > 0) {
                    show({
                        title: badgeToastTitle(earned),
                        message: finished ? "Program complete" : "Day skipped",
                        variant: "success",
                    })
                    markBadgesSeen(earned.map((badge) => badge.key))
                } else {
                    show({ title: finished ? "Program complete!" : "Day skipped", variant: "success" })
                }
            },
            onError: (error) => {
                setConfirm(null)
                show({ title: getTrainingErrorMessage(error, "Couldn't skip this day."), variant: "error" })
            },
        })
    }

    const onLeave = () => {
        if (leave.isPending) return
        leave.mutate(program.id, {
            onSuccess: () => {
                setConfirm(null)
                show({ title: `You left ${program.name}`, variant: "success" })
            },
            onError: (error) => {
                setConfirm(null)
                show({ title: getTrainingErrorMessage(error, "Couldn't leave this program."), variant: "error" })
            },
        })
    }

    return (
        <div className={styles.page}>
            <BackHeader title={program.name} fallback="/training/programs" />

            <div className={styles.body}>
                <header className={styles.header}>
                    <p className={styles.byline}>
                        <Icon icon="mdi:check-decagram-outline" width={16} height={16} aria-hidden="true" />
                        Goatza program
                        {program.locked && <ProBadge size="sm" />}
                    </p>
                    <h1 className={styles.name}>{program.name}</h1>
                    {tags.length > 0 && (
                        <ul className={styles.tags} aria-label="About this program">
                            {tags.map((tag, i) => (
                                <li key={`${tag}-${i}`} className={styles.tag}>
                                    {tag}
                                </li>
                            ))}
                        </ul>
                    )}
                    {program.summary && <p className={styles.summary}>{program.summary}</p>}
                    {description.map((text, i) => (
                        <p key={i} className={styles.description}>
                            {text}
                        </p>
                    ))}
                </header>

                {status === "active" && enrollment && (
                    <section className={styles.progressCard} aria-labelledby="program-progress">
                        <h2 id="program-progress" className={styles.cardTitle}>
                            Your progress
                        </h2>
                        <ProgramBar
                            value={programProgressValue(enrollment)}
                            label={programProgressLabel(enrollment.done_days, enrollment.total_days)}
                        />
                        <p className={styles.progressText}>
                            {programProgressLabel(enrollment.done_days, enrollment.total_days)}
                        </p>
                        {current && (
                            <p className={styles.nextDay}>
                                <span className={styles.nextLabel}>Up next</span>
                                {programDayLabel(current)}
                                {current.title ? `: ${current.title}` : ""}
                            </p>
                        )}
                    </section>
                )}

                <section aria-labelledby="program-weeks">
                    <h2 id="program-weeks" className={styles.sectionTitle}>
                        {program.weeks.length} {plural(program.weeks.length, "week")} · {program.days_count}{" "}
                        {plural(program.days_count, "day")}
                    </h2>
                    <div className={styles.weeks}>
                        {program.weeks.map((week) => (
                            <WeekBlock
                                key={week.number}
                                week={week}
                                open={toggled[week.number] ?? week.number === (openWeek ?? program.weeks[0]?.number)}
                                onToggle={(next) => setToggled((was) => ({ ...was, [week.number]: next }))}
                            />
                        ))}
                    </div>
                </section>
            </div>

            <div className={styles.actionBar}>
                {status === "active" ? (
                    <>
                        <Button
                            fullWidth
                            className={styles.startDay}
                            disabled={!current || !currentFound}
                            loading={start.startingDayId !== null}
                            onClick={trainDay}
                            leftIcon={<Icon icon="mdi:play" width={20} height={20} />}
                        >
                            <span className={styles.startDayLabel}>
                                {current ? `Start Day ${current.order}${current.title ? `: ${current.title}` : ""}` : "All days done"}
                            </span>
                        </Button>
                        <button
                            type="button"
                            className={styles.moreBtn}
                            aria-label="Program options"
                            onClick={() => setMenuOpen(true)}
                        >
                            <Icon icon="mdi:dots-horizontal" width={24} height={24} />
                        </button>
                    </>
                ) : status === "completed" ? (
                    <div className={styles.completedRow}>
                        {finishedOn && (
                            <p className={styles.completedOn}>
                                <Icon icon="mdi:check-circle" width={18} height={18} aria-hidden="true" />
                                {finishedOn}
                            </p>
                        )}
                        <Button
                            fullWidth
                            variant="outline"
                            loading={startProgram.isPending}
                            onClick={() => begin()}
                            leftIcon={<Icon icon={program.locked ? "mdi:lock-outline" : "mdi:restart"} width={20} height={20} />}
                        >
                            Start again
                        </Button>
                    </div>
                ) : (
                    <Button
                        fullWidth
                        loading={startProgram.isPending}
                        onClick={() => begin()}
                        leftIcon={<Icon icon={program.locked ? "mdi:lock-outline" : "mdi:flag-outline"} width={20} height={20} />}
                    >
                        Start program
                    </Button>
                )}
            </div>

            <OverlayPresence>
                {menuOpen && (
                    <TrainingSheet title={program.name} onClose={() => setMenuOpen(false)}>
                        {(close) => (
                            <div className={styles.menu}>
                                {current && (
                                    <button
                                        type="button"
                                        className={styles.menuItem}
                                        onClick={() => {
                                            close()
                                            whenHistorySettled(() => setConfirm("skip"))
                                        }}
                                    >
                                        <Icon icon="mdi:debug-step-over" width={20} height={20} aria-hidden="true" />
                                        Skip this day
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className={styles.menuItem}
                                    data-tone="danger"
                                    onClick={() => {
                                        close()
                                        whenHistorySettled(() => setConfirm("leave"))
                                    }}
                                >
                                    <Icon icon="mdi:exit-run" width={20} height={20} aria-hidden="true" />
                                    Leave program
                                </button>
                            </div>
                        )}
                    </TrainingSheet>
                )}
            </OverlayPresence>

            {start.dialog}

            <ConfirmDialog
                open={switchFrom !== null}
                title={`You're following ${switchFrom?.name ?? "another program"}.`}
                message={`Switch to ${program.name}? Your progress there is kept.`}
                confirmLabel="Switch"
                cancelLabel="Keep current"
                onConfirm={() => {
                    setSwitchFrom(null)
                    begin(true)
                }}
                onCancel={() => setSwitchFrom(null)}
            />

            <ConfirmDialog
                open={confirm === "skip"}
                title={`Skip ${current ? programDayLabel(current) : "this day"}?`}
                message="You can still train it as a normal session."
                confirmLabel={skip.isPending ? "Skipping…" : "Skip day"}
                cancelLabel="Cancel"
                onConfirm={onSkip}
                onCancel={() => {
                    if (!skip.isPending) setConfirm(null)
                }}
            />

            <ConfirmDialog
                open={confirm === "leave"}
                title={`Leave ${program.name}?`}
                message="Starting it again later begins from Day 1."
                confirmLabel={leave.isPending ? "Leaving…" : "Leave program"}
                cancelLabel="Cancel"
                tone="danger"
                onConfirm={onLeave}
                onCancel={() => {
                    if (!leave.isPending) setConfirm(null)
                }}
            />
        </div>
    )
}

function WeekBlock({ week, open, onToggle }: { week: ProgramWeek; open: boolean; onToggle: (open: boolean) => void }) {
    const panelId = `program-week-${week.number}`
    const done = week.days.filter((day) => day.state === "done" || day.state === "skipped").length
    return (
        <section className={styles.week} data-open={open ? "" : undefined}>
            <h3 className={styles.weekHeading}>
                <button
                    type="button"
                    className={styles.weekToggle}
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => onToggle(!open)}
                >
                    <span className={styles.weekTitle}>
                        Week {week.number}
                        {week.title ? ` · ${week.title}` : ""}
                    </span>
                    <span className={styles.weekCount}>
                        {done}/{week.days.length}
                    </span>
                    <Icon icon="mdi:chevron-down" width={22} height={22} className={styles.weekChevron} aria-hidden="true" />
                </button>
            </h3>
            <div id={panelId} className={styles.weekPanel} hidden={!open}>
                {week.notes && <p className={styles.weekNotes}>{week.notes}</p>}
                <ol className={styles.days}>
                    {week.days.map((day) => (
                        <DayRow key={day.id} day={day} />
                    ))}
                </ol>
            </div>
        </section>
    )
}

function DayRow({ day }: { day: ProgramDay }) {
    const state = programDayState(day.state)
    const { routine } = day
    const body = (
        <>
            <span className={styles.dayState} data-state={day.state}>
                <Icon icon={state.icon} width={20} height={20} aria-hidden="true" />
                <span className={styles.dayStateWord}>{state.word}</span>
            </span>
            <span className={styles.dayText}>
                <span className={styles.dayName}>
                    Day {day.order}
                    {day.title ? ` · ${day.title}` : ""}
                    {routine.locked && routine.available && <ProBadge size="sm" />}
                </span>
                {routine.available ? (
                    <span className={styles.dayMeta}>
                        {[
                            routine.name,
                            routine.estimated_minutes ? `${routine.estimated_minutes} min` : null,
                            `${routine.exercises_count} ${plural(routine.exercises_count, "exercise")}`,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                ) : (
                    <span className={styles.removed}>Removed</span>
                )}
                {day.notes && <span className={styles.dayTip}>{day.notes}</span>}
            </span>
        </>
    )
    return (
        <li className={styles.day} data-state={day.state} data-removed={routine.available ? undefined : ""}>
            {routine.available ? (
                <Link href={`/training/routines/${routine.id}`} className={styles.dayLink}>
                    {body}
                    <Icon icon="mdi:chevron-right" width={20} height={20} className={styles.chevron} aria-hidden="true" />
                </Link>
            ) : (
                <div className={styles.dayLink}>{body}</div>
            )}
        </li>
    )
}
