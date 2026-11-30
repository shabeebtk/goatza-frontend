import { PROMOTED_LABEL } from "../../boosts"
import styles from "./PromotedLabel.module.css"

/**
 * "Promoted": small, muted, readable in both themes. Text, never an icon
 * alone; a paid placement always says so.
 */
export default function PromotedLabel({ className }: { className?: string }) {
  return (
    <span
      className={className ? `${styles.label} ${className}` : styles.label}
      aria-label={PROMOTED_LABEL}
      data-promoted-label=""
    >
      {PROMOTED_LABEL}
    </span>
  )
}
