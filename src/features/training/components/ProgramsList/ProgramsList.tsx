"use client"

/**
 * /training/programs: Goatza's training programs, a few weeks of days each,
 * one routine a day. The player's sport first (a Select when they play more
 * than one); a Pro program is listed and readable, with the Pro badge, and
 * only starting it asks for Pro (on its page).
 */

import { useState } from "react"
import { Icon } from "@iconify/react"

import { BackHeader, Select } from "@/shared/components/ui"

import { usePrograms, useTrainingCatalog } from "../../hooks/useTraining"
import { getTrainingErrorMessage } from "../../trainingErrors"
import { primarySportId } from "../../utils/settingsOptions"
import { RetryState } from "../Controls/Controls"
import ProgramCard from "../ProgramCard/ProgramCard"
import styles from "./ProgramsList.module.css"

export default function ProgramsList() {
    const catalogQuery = useTrainingCatalog()
    const catalog = catalogQuery.data
    const sports = catalog?.sports ?? []
    const [picked, setPicked] = useState<string | null>(null)
    // One sport (or none): no filter; the server lists what covers it.
    const sportId = sports.length > 1 ? picked ?? primarySportId(catalog) : null
    const list = usePrograms(sportId, { enabled: !catalogQuery.isPending })

    return (
        <div className={styles.page}>
            <BackHeader title="Programs" fallback="/training" />

            <div className={styles.body}>
                <p className={styles.intro}>A few weeks of training, one day at a time. Each day is a routine.</p>

                {sports.length > 1 && (
                    <div className={styles.sportRow}>
                        <Select
                            aria-label="Sport"
                            options={sports.map((sport) => ({ value: sport.id, label: sport.name }))}
                            value={sportId ?? ""}
                            onChange={(value: string) => setPicked(value)}
                            size="sm"
                            sheetTitle="Sport"
                        />
                    </div>
                )}

                {list.isPending ? (
                    <ul className={styles.list} aria-busy="true" aria-label="Loading programs">
                        {[0, 1, 2].map((key) => (
                            <li key={key} className={styles.skeleton} />
                        ))}
                    </ul>
                ) : list.isError && !list.data ? (
                    <RetryState
                        message={getTrainingErrorMessage(list.error, "Couldn't load the programs.")}
                        onRetry={() => void list.refetch()}
                    />
                ) : list.data.length === 0 ? (
                    <div className={styles.empty}>
                        <Icon icon="mdi:calendar-clock-outline" width={32} height={32} aria-hidden="true" />
                        <p>Programs are on their way.</p>
                    </div>
                ) : (
                    <ul className={styles.list}>
                        {list.data.map((program) => (
                            <li key={program.id}>
                                <ProgramCard program={program} catalog={catalog} />
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}
