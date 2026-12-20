/** A per-match or per-90 figure: always two decimals, so a column lines up. */
export const formatRate = (value: number | null): string =>
    value === null || !Number.isFinite(value) ? "—" : value.toFixed(2)
