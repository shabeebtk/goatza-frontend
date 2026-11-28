import styles from "./ProBadge.module.css"

/** The sizes follow Avatar's; there is none for xs, where it could not be read. */
export type ProBadgeSize = "sm" | "md" | "lg" | "xl"

/**
 * The "PRO" pill: this account is on a paid plan. It says nothing else, and
 * never that a person or a club has been checked (that is the verified tick, on
 * the organization's own page).
 */
export default function ProBadge({
  size = "md",
  className = "",
}: {
  size?: ProBadgeSize
  className?: string
}) {
  return (
    <span
      className={`${styles.badge} ${styles[size]} ${className}`}
      role="img"
      aria-label="Goatza Pro"
    >
      PRO
    </span>
  )
}
