"use client"

/**
 * The home's "Your program" card, while the player follows one: its name,
 * "Week 1 · Day 2 · Ball mastery", the bar, "5 of 12 days", and Start day.
 * The body opens the program's page; Start day trains the current day
 * (useStartSession: the routine is fetched first, and a session already in
 * progress is asked about).
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import { Button } from "@/shared/components/ui"

import { useStartSession } from "../../hooks/useStartSession"
import type { HomeProgram } from "../../types"
import { programDayLabel, programProgressLabel, programProgressValue } from "../../utils/programs"
import { ProgramBar } from "./ProgramCard"
import styles from "./ProgramHomeCard.module.css"

export default function ProgramHomeCard({ program }: { program: HomeProgram }) {
    const start = useStartSession()
    const day = program.current_day
    const routine = program.routine
    const progress = programProgressLabel(program.done_days, program.total_days)
    const dayLine = day
        ? [programDayLabel(day), day.title || routine?.name || null].filter(Boolean).join(" · ")
        : null

    return (
        <section className={styles.card} aria-labelledby="home-program">
            <Link href={`/training/programs/${program.program_id}`} className={styles.body}>
                <span className={styles.eyebrow} id="home-program">
                    Your program
                </span>
                <span className={styles.name}>{program.name}</span>
                {dayLine && <span className={styles.day}>{dayLine}</span>}
                <ProgramBar value={programProgressValue(program)} label={progress} />
                <span className={styles.progress}>{progress}</span>
                <Icon icon="mdi:chevron-right" width={22} height={22} className={styles.chevron} aria-hidden="true" />
            </Link>
            {day && (
                <div className={styles.actions}>
                    <Button
                        variant="brand"
                        fullWidth
                        loading={start.startingDayId !== null}
                        leftIcon={<Icon icon="mdi:play" width={20} height={20} />}
                        onClick={() =>
                            void start.startProgramDay(
                                { name: program.name },
                                {
                                    id: day.id,
                                    week: day.week,
                                    order: day.order,
                                    routineId: routine?.id ?? "",
                                    available: Boolean(routine),
                                }
                            )
                        }
                    >
                        Start day
                    </Button>
                </div>
            )}
            {start.dialog}
        </section>
    )
}
