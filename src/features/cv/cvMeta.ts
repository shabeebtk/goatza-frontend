/**
 * Sports CV — display copy.
 *
 * Kept out of the components so the CV prints the same words for the same enum
 * value everywhere, the way `careerMeta` and `achievementMeta` do for theirs.
 *
 * `EXPERIENCE_LEVEL_LABELS` duplicates the private maps in
 * `UserSportsEditModal` and `UserSportsSection` — neither is exported, and both
 * are inside client components the CV has no other reason to pull in. Same
 * precedent as `issuerInitials` in achievementMeta. The strings must match the
 * backend's `UserSport.ExperienceLevel` values, and all three copies must agree.
 */

export const EXPERIENCE_LEVEL_LABELS: Record<string, string> = {
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced",
    professional: "Professional",
}

export const experienceLevelLabel = (value: string): string =>
    EXPERIENCE_LEVEL_LABELS[value] ?? value

/**
 * "175 cm" / "68.5 kg" — the measurables, or null when the player never gave
 * one. Null rather than a dash: a bio-data sheet with an empty row reads as
 * unfinished, so the row simply is not printed.
 */
export const heightLabel = (cm: number | null): string | null =>
    cm ? `${cm} cm` : null

export const weightLabel = (kg: number | null): string | null =>
    kg ? `${kg} kg` : null

/** "tel:+919876543210" — the number as stored, minus anything a dialer chokes on. */
export const phoneTelHref = (phone: string): string =>
    `tel:${phone.replace(/[^\d+]/g, "")}`

/**
 * The digits wa.me wants (country code, no "+"), or null when the number
 * cannot be read as one.
 *
 * The account's phone is stored as typed — "8 to 15 digits, optionally
 * starting with +" — so a number without a country code is common. A 10-digit
 * Indian mobile (starts 6–9) is the one case safe to complete: guessing any
 * other prefix would open a chat with a stranger, so those get Call only.
 */
export function whatsappNumber(phone: string): string | null {
    const trimmed = phone.trim()
    const digits = trimmed.replace(/\D/g, "")

    if (trimmed.startsWith("+")) return digits.length >= 8 ? digits : null
    if (trimmed.startsWith("00") && digits.length >= 10) return digits.slice(2)
    if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`
    if (digits.length === 11 && /^0[6-9]/.test(digits)) return `91${digits.slice(1)}`
    if (digits.length === 12 && /^91[6-9]/.test(digits)) return digits
    return null
}

/** "1:05" — a clip's length for the thumbnail chip. Null for a missing one. */
export function clipDurationLabel(seconds: number | null): string | null {
    if (!seconds || seconds <= 0) return null
    const total = Math.round(seconds)
    const minutes = Math.floor(total / 60)
    return `${minutes}:${String(total % 60).padStart(2, "0")}`
}
