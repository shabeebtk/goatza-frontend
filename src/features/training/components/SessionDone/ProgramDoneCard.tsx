"use client"

/**
 * The done screen's Program card, when the save trained a program day:
 * "Week 1 · Day 2 done", the bar, and what's next ("Next: Week 1 · Day 3 ·
 * Juggling"). The save that finishes the program says "Program complete!"
 * with the program's name, and comes in with a small celebration (none with
 * reduced motion). Always a link to the program's page.
 */

import Link from "next/link"
import { Icon } from "@iconify/react"

import type { ProgramSummary } from "../../types"
import { programDayLabel, programProgressLabel, programProgressValue } from "../../utils/programs"
import { ProgramBar } from "../ProgramCard/ProgramCard"
import styles from "./ProgramDoneCard.module.css"

export default function ProgramDoneCard({ program }: { program: ProgramSummary }) {
    const complete = program.completed || program.status === "completed"
    const dayDone = program.day_done
    const next = complete ? null : program.current_day
    const progress = programProgressLabel(program.done_days, program.total_days)

    return (
        <section className={styles.card} data-complete={complete ? "" : undefined} aria-labelledby="done-program">
            <h2 id="done-program" className={styles.eyebrow}>
                <Icon icon={complete ? "mdi:trophy" : "mdi:calendar-check-outline"} width={18} height={18} aria-hidden="true" />
                Program
            </h2>
            {complete ? (
                <>
                    <p className={styles.headline}>Program complete!</p>
                    <p className={styles.name}>{program.name}</p>
                </>
            ) : (
                <>
                    <p className={styles.headline}>{dayDone ? `${programDayLabel(dayDone)} done` : program.name}</p>
                    {dayDone && <p className={styles.name}>{program.name}</p>}
                </>
            )}
            <ProgramBar value={programProgressValue(program)} label={progress} />
            <p className={styles.progress}>{progress}</p>
            {next && (
                <p className={styles.next}>
                    Next: {programDayLabel(next)}
                    {next.title ? ` · ${next.title}` : ""}
                </p>
            )}
            <Link href={`/training/programs/${program.program_id}`} className={styles.link}>
                View program
                <Icon icon="mdi:chevron-right" width={18} height={18} aria-hidden="true" />
            </Link>
        </section>
    )
}
