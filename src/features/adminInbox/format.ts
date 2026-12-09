/**
 * Words for the inbox cards. Pure, so the tests pin them.
 */

/** "0:42", "12:05", "1:02:03". Unknown or not positive → "". */
export function formatDuration(seconds: number | null | undefined): string {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return ""
    const total = Math.round(seconds)
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = total % 60
    const ss = String(s).padStart(2, "0")
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * "just now", "5m ago", "2h ago", "3d ago"; a week or more is the date
 * ("4 Dec"). Unknown → "".
 */
export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
    if (!iso) return ""
    const at = Date.parse(iso)
    if (Number.isNaN(at)) return ""
    const diff = Math.max(0, now - at)
    if (diff < MINUTE) return "just now"
    if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`
    if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`
    if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d ago`
    return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

/** The words a status reads as: "Unused" or "Used for {label}". */
export function usedForText(label: string | null | undefined): string {
    const name = (label ?? "").trim()
    return name ? `Used for ${name}` : "Used"
}
