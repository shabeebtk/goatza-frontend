"use client"

import { useState } from "react"

import { Button } from "@/shared/components/ui"

import type { Catalog } from "../../types"
import { coversAny } from "../../utils/settingsOptions"
import { MultiChips, SingleChips } from "../Controls/Controls"
import TrainingSheet from "../TrainingSheet/TrainingSheet"
import type { LibraryState } from "./libraryFilters"
import styles from "./TrainingLibrary.module.css"

/** Level, space, measure, equipment and "Fits my setup", applied together. */
export default function LibraryFiltersSheet({
    state,
    catalog,
    sportIds,
    onboarded,
    onApply,
    onClose,
}: {
    state: LibraryState
    catalog: Catalog | undefined
    sportIds: string[]
    onboarded: boolean
    onApply: (next: Pick<LibraryState, "level" | "space" | "measure" | "equipment" | "fits">) => void
    onClose: () => void
}) {
    const [draft, setDraft] = useState({
        level: state.level,
        space: state.space,
        measure: state.measure,
        equipment: state.equipment,
        fits: state.fits,
    })
    const set = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }))

    return (
        <TrainingSheet
            title="Filters"
            onClose={onClose}
            footer={(close) => (
                <div className={styles.sheetFooter}>
                    <Button
                        variant="ghost"
                        onClick={() => setDraft({ level: "", space: "", measure: "", equipment: [], fits: false })}
                    >
                        Clear
                    </Button>
                    <Button
                        variant="brand"
                        fullWidth
                        onClick={() => {
                            onApply(draft)
                            close()
                        }}
                    >
                        Show results
                    </Button>
                </div>
            )}
        >
            {() => (
                <div className={styles.sheetBody}>
                    <label className={styles.fitsRow} data-disabled={!onboarded ? "" : undefined}>
                        <span>
                            <span className={styles.groupTitle}>Fits my setup</span>
                            <span className={styles.groupHint}>
                                {onboarded
                                    ? "Only drills for your spaces and equipment."
                                    : "Set up your training first to use this."}
                            </span>
                        </span>
                        <input
                            type="checkbox"
                            className={styles.checkbox}
                            checked={draft.fits}
                            disabled={!onboarded}
                            onChange={(event) => set({ fits: event.target.checked })}
                        />
                    </label>

                    <section className={styles.group}>
                        <h3 className={styles.groupTitle}>Level</h3>
                        <SingleChips
                            label="Level"
                            allowNone
                            options={(catalog?.levels ?? []).map((row) => ({ value: row.key, label: row.label }))}
                            value={draft.level || null}
                            onChange={(level) => set({ level: level ?? "" })}
                        />
                    </section>
                    <section className={styles.group}>
                        <h3 className={styles.groupTitle}>Space</h3>
                        <SingleChips
                            label="Space"
                            allowNone
                            options={(catalog?.spaces ?? []).map((row) => ({ value: row.key, label: row.label }))}
                            value={draft.space || null}
                            onChange={(space) => set({ space: space ?? "" })}
                        />
                    </section>
                    <section className={styles.group}>
                        <h3 className={styles.groupTitle}>How it&apos;s logged</h3>
                        <SingleChips
                            label="How it's logged"
                            allowNone
                            options={(catalog?.measures ?? []).map((row) => ({ value: row.key, label: row.label }))}
                            value={draft.measure || null}
                            onChange={(measure) => set({ measure: measure ?? "" })}
                        />
                    </section>
                    <section className={styles.group}>
                        <h3 className={styles.groupTitle}>Equipment I have</h3>
                        <p className={styles.groupHint}>Drills that need only these (or nothing).</p>
                        <MultiChips
                            label="Equipment I have"
                            options={(catalog?.equipment ?? [])
                                .filter((row) => coversAny(row, sportIds))
                                .map((row) => ({ value: row.key, label: row.name, icon: row.icon || undefined }))}
                            value={draft.equipment}
                            onChange={(equipment) => set({ equipment })}
                        />
                    </section>
                </div>
            )}
        </TrainingSheet>
    )
}
