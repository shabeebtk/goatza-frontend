/**
 * Words for catalog keys. Keys are data: an unknown one shows itself, tidied,
 * rather than nothing.
 */

import type { Catalog } from "../types"

const tidy = (key: string) => (key ? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ") : "")

export const measureLabel = (catalog: Catalog | undefined, key: string): string =>
    catalog?.measures.find((row) => row.key === key)?.label ?? tidy(key)

export const levelLabel = (catalog: Catalog | undefined, key: string): string =>
    catalog?.levels.find((row) => row.key === key)?.label ?? tidy(key)

export const spaceLabel = (catalog: Catalog | undefined, key: string): string =>
    catalog?.spaces.find((row) => row.key === key)?.label ?? tidy(key)

export const equipmentLabel = (catalog: Catalog | undefined, key: string): string =>
    catalog?.equipment.find((row) => row.key === key)?.name ?? tidy(key)

export const categoryOf = (catalog: Catalog | undefined, key: string) =>
    catalog?.categories.find((row) => row.key === key) ?? null

export const DEFAULT_CATEGORY_ICON = "mdi:whistle-outline"

/** How each measure is logged, as an example on the create sheet. */
export const MEASURE_EXAMPLES: Record<string, string> = {
    reps: "10 reps",
    weight_reps: "40 kg × 8",
    time: "hold 30 s",
    count: "best juggling run",
    count_in_time: "touches in 30 s",
    time_to_complete: "ladder in 12.4 s",
    distance: "400 m",
    distance_time: "20 m in 3.1 s",
    made_attempts: "7 of 10 shots",
    rounds: "5 rounds",
}
